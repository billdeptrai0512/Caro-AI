// "break" and not "ad": ad blockers hide or drop what is named "ad", and the game would hang or not start
const dialog = document.getElementById('break')
const video = dialog.querySelector('video')
const timer = dialog.querySelector('b')

// fetches the video while the losing banner is up, so it starts at once
export function preloadAd() {
    video.preload = 'auto'
    video.load() // picks the file for the way the screen is held now
}

// plays 3.5 seconds of video and resolves when it is over; without a video the player does not wait
// ponytail: plays our own files, swap in the ad network's call when there is an account
export async function showAd() {

    dialog.showModal()

    const isPlaying = await Promise.race([
        video.play().then(() => true, () => false),
        new Promise(resolve => setTimeout(resolve, 3000)) // a slow network
    ])

    let seconds = isPlaying ? 3.5 : 0

    dialog.onclose = () => seconds && dialog.showModal() // Esc does not skip it

    while (seconds) {
        timer.textContent = Math.ceil(seconds)
        await new Promise(resolve => setTimeout(resolve, 500))
        if (!document.hidden) seconds -= .5 // only counts while somebody can watch
    }

    timer.textContent = ''
    video.pause()
    dialog.close()

}
