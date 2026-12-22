var fetch = require('node-fetch')

var handler = async (m, { text, command, usedPrefix }) => {
    if (!text) throw `Example:\n${usedPrefix + command} Eva`
    var res = await fetch(global.API('https://api.github.com', '/search/repositories', { q: text }))
    if (!res.ok) throw 'Gagal mengambil data dari GitHub'
    var json = await res.json()
    var str = json.items.map((repo, index) => {
        return `
${1 + index}. *${repo.full_name}*${repo.fork ? ' (fork)' : ''}
_${repo.html_url}_
_Created on *${formatDate(repo.created_at)}*_
_Last update on *${formatDate(repo.updated_at)}*_
👁  ${repo.watchers}   🍴  ${repo.forks}   ⭐  ${repo.stargazers_count}
${repo.open_issues} Issue${repo.description ? `\n*Description:*\n${repo.description}` : ''}
*Clone:* \`\`\`$ git clone ${repo.clone_url}\`\`\`
`.trim()
    }).join('\n\n')
    m.reply(str)
}

handler.help = ['githubsearch'].map(v => v + ' <search>')
handler.tags = ['tools']
handler.command = /^g(ithub|h)search$/i
module.exports = handler

function formatDate(n, locale = 'en') {
    var d = new Date(n)
    return d.toLocaleDateString(locale, {
        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
        hour: 'numeric', minute: 'numeric', second: 'numeric'
    })
}
