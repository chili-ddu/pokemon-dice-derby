// Available even when downloading the game or connecting to the room fails.
export const bootScreen = document.querySelector<HTMLElement>('#bootScreen')!
export const bootRetry = document.querySelector<HTMLButtonElement>('#bootRetry')!
bootRetry.onclick = () => location.reload()
export const bootTimeout = setTimeout(() => {
  bootRetry.hidden = false
}, 10000)
