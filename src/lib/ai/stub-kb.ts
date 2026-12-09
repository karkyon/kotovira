/** スタブ会話エンジン用の知識。成功条件IDごとの質問・検出・ヒント。実AIでは使わない。 */
export type SlotKb = {
  q: Array<[string, string]>; // [英語, 日本語訳]
  detect: RegExp;
  hint: string; suggestion: string;
  ack?: (m: RegExpMatchArray, utter: string) => [string, string];
  expectNumber?: number; numberNoun?: string;
  final?: boolean;
};

const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, a: 1, single: 1, couple: 2 };
export const parseNumber = (s: string) => {
  const m = s.toLowerCase().match(/\b(\d+|one|two|three|four|five|six|seven)\b/);
  if (!m) return null;
  return /\d/.test(m[1]) ? Number(m[1]) : NUM[m[1]];
};

export const KB: Record<string, SlotKb> = {
  reservation_name: {
    q: [["Could I have the name the booking is under?", "ご予約はどなたのお名前でしょうか？"], ["May I have your name, please?", "お名前をいただけますか？"], ["What name is the reservation under?", "ご予約のお名前は？"]],
    detect: /\b(arima|under|name|reservation|booking)\b/i,
    hint: "予約名を伝える（under the name ～）", suggestion: "I have a reservation under the name Arima.",
    ack: (_m, u) => (/arima/i.test(u) ? ["Thank you, Arima. I've found your booking.", "ありがとうございます、有馬様。ご予約を確認しました。"] : ["Thank you. I've found your booking.", "ありがとうございます。ご予約を確認しました。"]),
  },
  guest_count: {
    q: [["How many guests will be staying?", "何名様でご宿泊ですか？"], ["Is it for two guests?", "2名様でよろしいですか？"], ["And how many people is the room for?", "お部屋は何名様用でしょうか？"]],
    detect: /\b(\d+|one|two|three|four|five|guests?|people|persons?|of us|yes|that's right|correct)\b/i,
    hint: "人数を伝える（two guests）", suggestion: "It's for two guests.", expectNumber: 2, numberNoun: "guests",
  },
  nights: {
    q: [["And how many nights will you be staying with us?", "何泊のご滞在でしょうか？"], ["How long will you be staying?", "ご滞在はどのくらいですか？"], ["Could you confirm the number of nights?", "宿泊数をご確認いただけますか？"]],
    detect: /\b(\d+|one|two|three|four|five)\s*(nights?|days?)\b|\bnights?\b/i,
    hint: "泊数を伝える（two nights）", suggestion: "It's for two nights.", expectNumber: 2, numberNoun: "nights",
  },
  checkin_complete: {
    q: [["Here's your key. You're in room 1204 on the twelfth floor. Enjoy your stay!", "こちらが鍵です。12階の1204号室です。ごゆっくりどうぞ。"], ["All set. Your room is 803, and breakfast is from seven to ten. Have a nice stay!", "手続き完了です。お部屋は803号室、朝食は7時から10時です。"]],
    detect: /$^/, hint: "お礼を言う", suggestion: "Thank you very much.", final: true,
  },
  gate: {
    q: [["Where are you flying to next?", "次はどちらへ向かわれますか？"], ["Which flight are you connecting to?", "乗り継ぎ便はどちらですか？"]],
    detect: /\b(flight|to|gate|[A-Z]{2}\s?\d{2,4}|connect)/i,
    hint: "便名か行き先を伝える", suggestion: "I'm connecting to flight NH 12 to Tokyo.",
    ack: () => ["That flight leaves from gate 52. Take the train to Terminal C.", "その便は52番ゲートです。電車でターミナルCへ行ってください。"],
  },
  boarding_time: {
    q: [["Do you know your boarding time?", "搭乗時刻はご存知ですか？"]],
    detect: /\b(what time|when|boarding|time)\b/i,
    hint: "搭乗時刻を尋ねる", suggestion: "What time does boarding start?",
    ack: () => ["Boarding starts at 2:40, so you have about forty minutes.", "搭乗は2時40分からです。あと40分ほどあります。"],
  },
  airport_done: { q: [["You're welcome. Have a safe flight!", "どういたしまして。お気をつけて。"]], detect: /$^/, hint: "", suggestion: "Thank you!", final: true },
  order_main: {
    q: [["Are you ready to order?", "ご注文はお決まりですか？"], ["What would you like to have today?", "本日は何になさいますか？"]],
    detect: /\b(I'?d like|I'll have|can I (get|have)|could I (get|have)|please|steak|pasta|salad|fish|burger|chicken)\b/i,
    hint: "料理を注文する（I'd like ～）", suggestion: "I'd like the salmon, please.",
    ack: () => ["Great choice.", "いいですね。"],
  },
  drink: {
    q: [["Anything to drink?", "お飲み物はいかがですか？"], ["Would you like something to drink with that?", "一緒にお飲み物は？"]],
    detect: /\b(water|tea|coffee|beer|wine|juice|soda|no,? thanks|nothing)\b/i,
    hint: "飲み物を頼む／断る", suggestion: "Just water, please.",
  },
  bill: {
    q: [["Will that be all?", "以上でよろしいですか？"]],
    detect: /\b(yes|that's all|that's it|check|bill)\b/i, hint: "以上だと伝える", suggestion: "Yes, that's all. Thank you.",
  },
  restaurant_done: { q: [["Perfect. Your food will be out shortly.", "かしこまりました。すぐにお持ちします。"]], detect: /$^/, hint: "", suggestion: "Thank you.", final: true },
  weekend_plan: {
    q: [["Any plans for the weekend?", "週末の予定は？"], ["So, what are you up to this weekend?", "今週末は何をするの？"]],
    detect: /\b(going to|gonna|plan|will|I'?m|visit|watch|go|stay)\b/i, hint: "予定を話す（I'm going to ～）", suggestion: "I'm going to visit my parents.",
    ack: () => ["Oh, that sounds nice!", "いいね！"],
  },
  ask_back: {
    q: [["Anything else you want to ask me?", "何か聞きたいことはある？"]],
    detect: /\b(you|your|how about|what about)\b/i, hint: "相手にも聞き返す（How about you?）", suggestion: "How about you?",
    ack: () => ["Me? I'm just going to relax at home.", "私？家でゆっくりするよ。"],
  },
  smalltalk_done: { q: [["Well, have a great weekend!", "じゃあ、いい週末を！"]], detect: /$^/, hint: "", suggestion: "You too!", final: true },
  new_date: {
    q: [["Which day works better for you?", "何日がご都合よろしいですか？"]],
    detect: /\b(monday|tuesday|wednesday|thursday|friday|next week|tomorrow|\d{1,2}(st|nd|rd|th)?)\b/i, hint: "候補日を伝える", suggestion: "Would Thursday afternoon work for you?",
  },
  reason: {
    q: [["Sure. May I ask why you need to reschedule?", "変更の理由を伺っても？"]],
    detect: /\b(because|due to|conflict|meeting|sick|trip|something came up)\b/i, hint: "理由を伝える（Something came up）", suggestion: "Something came up on Tuesday, I'm afraid.",
  },
  business_done: { q: [["Thursday at 3 works. I'll send an updated invite.", "木曜3時で大丈夫です。招待を送り直します。"]], detect: /$^/, hint: "", suggestion: "Thank you, I appreciate it.", final: true },
};

export const GREETINGS: Array<[string, string]> = [
  ["Good evening, and welcome. How can I help you tonight?", "こんばんは、ようこそ。本日はどうなさいましたか？"],
  ["Hi there! What can I do for you?", "こんにちは。どうされましたか？"],
  ["Hello, welcome. How may I help you?", "いらっしゃいませ。ご用件を伺います。"],
];

export const SCENE_GREETINGS: Record<string, Array<[string, string]>> = {
  "hotel-checkin-standard": [
    ["Good evening, and welcome to the Harbor View Hotel. How can I help you tonight?", "こんばんは、ハーバービューホテルへようこそ。本日はどうなさいましたか？"],
    ["Hi, welcome! Checking in?", "いらっしゃいませ。チェックインですか？"],
    ["Good evening. How may I help you?", "こんばんは。ご用件を伺います。"],
  ],
  "airport-transfer": [["Hi, can I help you? You look a little lost.", "お困りですか？"], ["Excuse me, do you need any help?", "何かお手伝いしましょうか？"]],
  "restaurant-order": [["Hi, welcome! Here's the menu. I'll be your server tonight.", "いらっしゃいませ。本日担当します。"], ["Good evening! Table for one?", "こんばんは。お一人様ですか？"]],
  "smalltalk-weekend": [["Hey! Long week, huh?", "やあ、長い一週間だったね。"], ["Hi! Finally Friday!", "やっと金曜だね！"]],
  "meeting-reschedule": [["Hi, thanks for calling. What can I do for you?", "お電話ありがとうございます。"]],
};

export const TWISTS: Record<string, [string, string]> = {
  "hotel-checkin-standard": ["We have a quieter room on a higher floor. Would you like that?", "上の階に少し静かなお部屋がございますが、いかがですか？"],
  "restaurant-order": ["Just so you know, the salmon comes with a cream sauce. Is that okay?", "サーモンにはクリームソースがかかりますが大丈夫ですか？"],
  "airport-transfer": ["By the way, the security line is long today. You may want to hurry.", "今日は保安検査が混んでいるので急いだほうがいいですよ。"],
};
