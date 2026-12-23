// Counts what happens in the rounds, nothing about who plays. The table is in supabase.sql.
// "diary" and not "track" or "stats": ad blockers drop files with such names, and the game would not start

// from Supabase > Project Settings. Only the PUBLISHABLE key goes here: everybody can read this file
const SERVER = 'https://rgzhipffihdxfnklrbak.supabase.co'
const KEY = 'sb_publishable_1Q12fP8lukGHLr2JLrOU0Q_xcnwPps0'

const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname) // our own tests do not count

// name: visit, start (first mark), win, lose, ad (it begins), next (plays on)
export function note(name, level, line) {

    if (!SERVER || isLocal) return

    fetch(`${SERVER}/rest/v1/diary`, {
        method: 'POST',
        keepalive: true, // arrives even when the player leaves
        headers: { apikey: KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, level, line })
    }).catch(() => {}) // the game goes on without it

}
