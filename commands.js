
import config from './config.js';

export async function handleCommand(sock, msg, command, args) {

  const jid = msg.key.remoteJid;

  switch (command.toLowerCase()) {

    case 'menu':
      await sock.sendMessage(jid, {
        text: `
╭━━〔 ${config.botName} 〕━━╮
┃
┃ 👑 BOT INFORMATION
┃
┃ 🤖 Bot: ${config.botName}
┃ ⚡ Version: ${config.version}
┃
┃ 📌 COMMAND LIST
┃
┃ ${config.prefix}menu
┃ ${config.prefix}alive
┃ ${config.prefix}ping
┃ ${config.prefix}jid
┃
╰━━━━━━━━━━━━━━━━━━╯
        `
      });
      break;

    case 'alive':
      await sock.sendMessage(jid, {
        text: `✅ ${config.botName} IS ONLINE!`
      });
      break;

    case 'ping': {
      const start = Date.now();

      await sock.sendMessage(jid, {
        text: `🏓 PONG! ${Date.now() - start}ms`
      });
      break;
    }

    case 'jid':
      await sock.sendMessage(jid, {
        text: `📍 JID: ${jid}`
      });
      break;

    default:
      break;
  }
}
