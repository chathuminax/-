
import config from './config.js';
import { ownerCommand } from './owner.js';

export async function handleCommand(sock, msg, command, args) {

  const jid = msg.key.remoteJid;

  switch (command.toLowerCase()) {

    case 'menu':

      await sock.sendMessage(jid, {
        text: `
╭━━〔 HASHI X MD 〕━━╮
┃
┃ 👑 MINI WHATSAPP BOT
┃
┃ BOT: ${config.botName}
┃ VERSION: ${config.version}
┃
┃ ━━━ GENERAL ━━━
┃
┃ .menu
┃ .alive
┃ .ping
┃ .jid
┃
┃ ━━━ OWNER ━━━
┃
┃ .owner
┃ .restart
┃
╰━━━━━━━━━━━━━━━━╯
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
        text: `🏓 PONG: ${Date.now() - start}ms`
      });

      break;
    }

    case 'jid':

      await sock.sendMessage(jid, {
        text: `📍 JID: ${jid}`
      });

      break;

    case 'owner':
    case 'restart':

      await ownerCommand(sock, msg, command);

      break;

    default:
      break;

  }
}
