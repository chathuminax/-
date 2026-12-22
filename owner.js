
import config from './config.js';

export async function ownerCommand(sock, msg, command) {

  const jid = msg.key.remoteJid;
  const sender = msg.key.participant || jid;

  const botNumber = sock.user.id.split(':')[0].split('@')[0];

  const senderNumber = sender.split('@')[0].split(':')[0];

  const isOwner = senderNumber === botNumber;

  if (!isOwner) {
    await sock.sendMessage(jid, {
      text: '❌ This command is only for the bot owner.'
    });
    return;
  }

  switch (command) {

    case 'restart':
      await sock.sendMessage(jid, {
        text: '♻️ Restart command received.'
      });
      break;

    case 'owner':
      await sock.sendMessage(jid, {
        text: `👑 OWNER: ${config.ownerName}`
      });
      break;

    default:
      break;
  }
}
