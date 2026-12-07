// Frame sets load in parallel, with one cacheable request per animation family.
import directions from './sprites/directions.json?url'
import teamWalks from './sprites/teamWalks.json?url'
import portraits from './sprites/portraits.json?url'
import introAssets from './sprites/introAssets.json?url'
import podiumArt from './sprites/podiumArt.json?url'

async function frames(url: string) {
  const response = await fetch(url)
  if (!response.ok) throw new Error('Cannot load ' + url)
  return response.json()
}

const sets = { directions, teamWalks, portraits, introAssets, podiumArt }
export const sprites = Object.fromEntries(
  await Promise.all(Object.entries(sets).map(async ([name, url]) => [name, await frames(url)] as const)),
)
