// Notes what happens in the rounds. A player is only a random number kept in the browser. The tables are in supabase.sql.
// "diary" and not "track" or "stats": ad blockers drop files with such names, and the game would not start

// from Supabase > Project Settings. Only the PUBLISHABLE key goes here: everybody can read this file
export const SERVER = 'https://rgzhipffihdxfnklrbak.supabase.co'
export const KEY = 'sb_publishable_1Q12fP8lukGHLr2JLrOU0Q_xcnwPps0'

export const isLocal = /localhost$|^127\./.test(location.hostname) // our own tests do not count

// also what the referee knows this player by, so it stays between this browser and the server
export function getPlayer() {
    const player = localStorage.getItem('player') ?? crypto.randomUUID()
    localStorage.setItem('player', player)
    return player
}

// name: visit, shown (an ending banner), ad (it begins), watched (the ad is over), next (plays on)
// the referee notes start, win and lose: the server does not take those from here
export function note(name, level, line) {

    if (isLocal) return

    fetch(`${SERVER}/rest/v1/diary`, {
        method: 'POST',
        keepalive: true, // arrives even when the player leaves
        headers: { apikey: KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, level, line, player: getPlayer() })
    }).catch(() => {}) // the game goes on without it

}

// how many players the boss has beaten, and how many beat it; nothing when the server does not answer
export async function countBoss() {
    const response = await fetch(`${SERVER}/rest/v1/boss`, { headers: { apikey: KEY } }).catch(() => {})
    if (!response?.ok) return ''
    const [{ losers, winners }] = await response.json()
    return `${losers.toLocaleString('vi')} người đã thua · ${winners.toLocaleString('vi')} người thắng`
}
