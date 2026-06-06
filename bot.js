const TelegramBot = require('node-telegram-bot-api');
const express = require('express');

// ==================== CONFIG (ဒီနေရာပဲ ပြင်ရမယ်) ====================
const TOKEN = 'YOUR_BOT_TOKEN_HERE';   // BotFather ကရတဲ့ token
const ADMIN_IDS = [123456789];          // သင့် Telegram ID

// ==================== AUTO-REPLY KEYWORDS ====================
// keyword: reply ပုံစံနဲ့ ထပ်ထည့်နိုင်
const AUTO_REPLIES = {
  'hello': 'မင်္ဂလာပါ! 👋',
  'hi': 'ဟိုင်း! 😊',
  'ဟယ်လို': 'မင်္ဂလာပါ! 👋 ဘာကူညီပေးရမလဲ?',
  'price': '💰 ဈေးနှုန်းအတွက် admin ကို ဆက်သွယ်ပါ',
  'ဈေးနှုန်း': '💰 ဈေးနှုန်းအတွက် admin ကို ဆက်သွယ်ပါ',
  'rules': '📋 Group rules ကြည့်ဖို့ /rules ရိုက်ပါ',
  'စည်းကမ်း': '📋 Group rules ကြည့်ဖို့ /rules ရိုက်ပါ',
};

// ==================== WELCOME MESSAGE ====================
const WELCOME_MESSAGE = `👋 {name} မှ ကြိုဆိုပါတယ်!

📌 Group rules တွေ ဖတ်ကြည့်ပါ → /rules
🚫 Spam / link spam မလုပ်ပါနဲ့
😊 တစ်ဦးနဲ့တစ်ဦး လေးစားစွာ ဆက်ဆံပါ`;

// ==================== SPAM SETTINGS ====================
const SPAM = {
  blockLinks: true,        // external link block
  blockForwards: false,    // forward message block
  maxLength: 500,          // max message length (0 = unlimited)
  floodLimit: 5,           // 10 seconds အတွင်း ဒီထက်ပို message = mute
  floodSeconds: 10,
};

// ==================== STORAGE ====================
const userFlood = {};

// ==================== EXPRESS (Render free hosting) ====================
const app = express();
app.get('/', (_, res) => res.send('Bot is running! ✅'));
app.listen(process.env.PORT || 3000);

// ==================== BOT ====================
const bot = new TelegramBot(TOKEN, { polling: true });
console.log('✅ Bot started!');

// HELPERS
function isAdmin(id) { return ADMIN_IDS.includes(id); }
async function isChatAdmin(chatId, userId) {
  try {
    const m = await bot.getChatMember(chatId, userId);
    return ['administrator', 'creator'].includes(m.status);
  } catch { return false; }
}
function hasLink(text) {
  return /https?:\/\/|t\.me\/|www\./i.test(text);
}

// ==================== WELCOME ====================
bot.on('new_chat_members', (msg) => {
  msg.new_chat_members.forEach(member => {
    if (member.is_bot) return;
    const name = [member.first_name, member.last_name].filter(Boolean).join(' ');
    bot.sendMessage(msg.chat.id, WELCOME_MESSAGE.replace('{name}', name));
  });
});

// ==================== SPAM PROTECTION ====================
bot.on('message', async (msg) => {
  if (!msg.text || msg.chat.type === 'private') return;
  const { chat, from, text, message_id } = msg;

  const admin = await isChatAdmin(chat.id, from.id) || isAdmin(from.id);
  if (admin) return;

  // Link block
  if (SPAM.blockLinks && hasLink(text)) {
    await bot.deleteMessage(chat.id, message_id).catch(() => {});
    bot.sendMessage(chat.id, `🚫 ${from.first_name}, link ပို့ခြင်း ခွင့်မပြုပါ!`);
    return;
  }

  // Forward block
  if (SPAM.blockForwards && msg.forward_from) {
    await bot.deleteMessage(chat.id, message_id).catch(() => {});
    bot.sendMessage(chat.id, `🚫 ${from.first_name}, forward ခွင့်မပြုပါ!`);
    return;
  }

  // Length check
  if (SPAM.maxLength > 0 && text.length > SPAM.maxLength) {
    await bot.deleteMessage(chat.id, message_id).catch(() => {});
    bot.sendMessage(chat.id, `🚫 ${from.first_name}, message အရှည်ကြီး မပို့ပါနဲ့ (max ${SPAM.maxLength} chars)`);
    return;
  }

  // Flood check
  const key = `${chat.id}_${from.id}`;
  const now = Date.now();
  if (!userFlood[key]) userFlood[key] = [];
  userFlood[key] = userFlood[key].filter(t => now - t < SPAM.floodSeconds * 1000);
  userFlood[key].push(now);
  if (userFlood[key].length > SPAM.floodLimit) {
    await bot.restrictChatMember(chat.id, from.id, {
      permissions: { can_send_messages: false },
      until_date: Math.floor(now / 1000) + 60
    }).catch(() => {});
    bot.sendMessage(chat.id, `🔇 ${from.first_name} မြန်မြန်ပို့နေလို့ 1 မိနစ် mute လုပ်လိုက်တယ်`);
    userFlood[key] = [];
  }
});

// ==================== AUTO-REPLY ====================
bot.on('message', (msg) => {
  if (!msg.text || msg.chat.type === 'private') return;
  const lower = msg.text.toLowerCase();
  for (const [kw, reply] of Object.entries(AUTO_REPLIES)) {
    if (lower.includes(kw.toLowerCase())) {
      bot.sendMessage(msg.chat.id, reply, { reply_to_message_id: msg.message_id });
      break;
    }
  }
});

// ==================== POLL ====================
// /poll မေးခွန်း | option1 | option2
bot.onText(/\/poll (.+)/, async (msg, match) => {
  const parts = match[1].split('|').map(s => s.trim());
  if (parts.length < 3) {
    bot.sendMessage(msg.chat.id, '❌ ဥပမာ:\n/poll မင်္ဂလာပါလား | ဟုတ်ကဲ့ | မဟုတ်ဘူး');
    return;
  }
  await bot.sendPoll(msg.chat.id, parts[0], parts.slice(1), {
    is_anonymous: false
  }).catch(e => bot.sendMessage(msg.chat.id, '❌ ' + e.message));
});

// /vpoll - anonymous + multiple choice
bot.onText(/\/vpoll (.+)/, async (msg, match) => {
  const parts = match[1].split('|').map(s => s.trim());
  if (parts.length < 3) {
    bot.sendMessage(msg.chat.id, '❌ ဥပမာ:\n/vpoll မေးခွန်း | option1 | option2');
    return;
  }
  await bot.sendPoll(msg.chat.id, parts[0], parts.slice(1), {
    is_anonymous: true,
    allows_multiple_answers: true
  }).catch(e => bot.sendMessage(msg.chat.id, '❌ ' + e.message));
});

// ==================== ADMIN COMMANDS ====================

bot.onText(/\/ban/, async (msg) => {
  if (!await isChatAdmin(msg.chat.id, msg.from.id) && !isAdmin(msg.from.id)) return;
  if (!msg.reply_to_message) {
    bot.sendMessage(msg.chat.id, '❌ Ban လုပ်မည့် message ကို reply လုပ်ပြီး /ban ရိုက်ပါ');
    return;
  }
  const t = msg.reply_to_message.from;
  await bot.banChatMember(msg.chat.id, t.id)
    .then(() => bot.sendMessage(msg.chat.id, `🚫 ${t.first_name} ကို ban လုပ်လိုက်တယ်`))
    .catch(e => bot.sendMessage(msg.chat.id, '❌ ' + e.message));
});

bot.onText(/\/kick/, async (msg) => {
  if (!await isChatAdmin(msg.chat.id, msg.from.id) && !isAdmin(msg.from.id)) return;
  if (!msg.reply_to_message) {
    bot.sendMessage(msg.chat.id, '❌ Kick လုပ်မည့် message ကို reply လုပ်ပြီး /kick ရိုက်ပါ');
    return;
  }
  const t = msg.reply_to_message.from;
  await bot.banChatMember(msg.chat.id, t.id).catch(() => {});
  await bot.unbanChatMember(msg.chat.id, t.id).catch(() => {});
  bot.sendMessage(msg.chat.id, `👟 ${t.first_name} ကို kick လုပ်လိုက်တယ်`);
});

bot.onText(/\/mute(?:\s+(\d+))?/, async (msg, match) => {
  if (!await isChatAdmin(msg.chat.id, msg.from.id) && !isAdmin(msg.from.id)) return;
  if (!msg.reply_to_message) {
    bot.sendMessage(msg.chat.id, '❌ ဥပမာ: message ကို reply → /mute 30');
    return;
  }
  const t = msg.reply_to_message.from;
  const mins = match[1] ? parseInt(match[1]) : 60;
  await bot.restrictChatMember(msg.chat.id, t.id, {
    permissions: { can_send_messages: false },
    until_date: Math.floor(Date.now() / 1000) + mins * 60
  }).then(() => bot.sendMessage(msg.chat.id, `🔇 ${t.first_name} ကို ${mins} မိနစ် mute လုပ်လိုက်တယ်`))
    .catch(e => bot.sendMessage(msg.chat.id, '❌ ' + e.message));
});

bot.onText(/\/unmute/, async (msg) => {
  if (!await isChatAdmin(msg.chat.id, msg.from.id) && !isAdmin(msg.from.id)) return;
  if (!msg.reply_to_message) return;
  const t = msg.reply_to_message.from;
  await bot.restrictChatMember(msg.chat.id, t.id, {
    permissions: {
      can_send_messages: true, can_send_polls: true,
      can_send_other_messages: true, can_add_web_page_previews: true
    }
  }).then(() => bot.sendMessage(msg.chat.id, `🔊 ${t.first_name} ကို unmute လုပ်လိုက်တယ်`))
    .catch(() => {});
});

bot.onText(/\/rules/, (msg) => {
  bot.sendMessage(msg.chat.id,
    `📋 *Group Rules*\n\n` +
    `1️⃣ တစ်ဦးနဲ့တစ်ဦး လေးစားစွာ ဆက်ဆံပါ\n` +
    `2️⃣ Spam / link spam မလုပ်ပါနဲ့\n` +
    `3️⃣ Admin ညွှန်ကြားချက်ကို လိုက်နာပါ\n\n` +
    `⚠️ ချိုးဖောက်ရင် kick/ban ခံရမည်`,
    { parse_mode: 'Markdown' }
  );
});

bot.onText(/\/help/, async (msg) => {
  const admin = await isChatAdmin(msg.chat.id, msg.from.id) || isAdmin(msg.from.id);
  let text = `🤖 *Bot Commands*\n\n/rules - Group rules\n/poll မေးခွန်း | A | B - Poll\n/vpoll မေးခွန်း | A | B - Anonymous poll`;
  if (admin) text += `\n\n*Admin:*\n/ban - (reply) Ban\n/kick - (reply) Kick\n/mute 30 - (reply) Mute 30 မိနစ်\n/unmute - (reply) Unmute`;
  bot.sendMessage(msg.chat.id, text, { parse_mode: 'Markdown' });
});

bot.onText(/\/start/, (msg) => {
  if (msg.chat.type !== 'private') return;
  bot.sendMessage(msg.chat.id, `👋 မင်္ဂလာပါ!\n\nဒီ bot ကို group ထဲ admin အဖြစ် ထည့်ပြီး သုံးပါ။\n/help - commands ကြည့်ရ`);
});

bot.onText(/\/myid/, (msg) => {
  bot.sendMessage(msg.chat.id, `🆔 သင့် ID: ${msg.from.id}`);
});
