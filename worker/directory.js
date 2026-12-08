import { DurableObject } from 'cloudflare:workers'
import { roomLimit } from './security.js'

// One serialized allocator for all regions. Only CREATE and room disposal touch it.
// Keep opaque Durable Object IDs, never an IP address or an invitation link.
export class DerbyDirectory extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.sql = ctx.storage.sql
    this.sql.exec('CREATE TABLE IF NOT EXISTS slots (address TEXT PRIMARY KEY, creator TEXT, member TEXT)')
  }
  release(address) {
    this.sql.exec('DELETE FROM slots WHERE address=?', address)
  }
  room(address) {
    return this.env.ROOMS.get(this.env.ROOMS.idFromString(address))
  }
  reserve(address, creator, member) {
    // Do not interleave two creations between checking the old room and installing its replacement.
    return this.ctx.blockConcurrencyWhile(async () => {
      const slots = this.sql.exec('SELECT * FROM slots').toArray()
      let count = slots.length
      const previous = slots.find((s) => s.creator === creator)
      if (count >= roomLimit) {
        // Recover even if a previous room expired during a Worker restart.
        for (const s of slots) {
          if (await this.room(s.address).active()) continue
          this.release(s.address)
          count--
        }
      }
      if (previous) {
        const status = await this.room(previous.address).replaceCreator(previous.member, count >= roomLimit)
        if (status === 'capacity') return false
        if (status === 'closed') this.release(previous.address)
        else this.sql.exec('UPDATE slots SET creator=NULL,member=NULL WHERE address=?', previous.address)
      } else if (count >= roomLimit) return false
      this.sql.exec('INSERT INTO slots VALUES(?,?,?)', address, creator, member)
      await this.room(address).prepare(member)
      return true
    })
  }
}
