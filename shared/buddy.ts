// Buddy Partner & Friendship rules shared between Worker and UI.
export type TreatKind = "BERRY" | "PUFF" | "CAKE";

export const FRIENDSHIP_MAX = 250;
export const BUDDY_PET_FRIENDSHIP = 8;
export const BUDDY_BATTLE_WIN_FRIENDSHIP = 10;
export const BUDDY_BATTLE_LOSS_FRIENDSHIP = 5;
export const BUDDY_DAILY_TREAT_LIMIT = 3;
export const BUDDY_NICKNAME_MAX = 24;

export const FRIENDSHIP_LEVELS = [
  { hearts: 1, min: 0, title: "เพื่อนใหม่", endureChance: 0 },
  { hearts: 2, min: 25, title: "เพื่อนซี้", endureChance: 0 },
  { hearts: 3, min: 60, title: "คู่หูรู้ใจ", endureChance: 0.15 },
  { hearts: 4, min: 120, title: "สนิทสุดๆ", endureChance: 0.25 },
  { hearts: 5, min: 200, title: "คู่หูตลอดกาล", endureChance: 0.35 },
] as const;

export const BUDDY_TREATS: Record<TreatKind, {
  icon: string;
  label: string;
  price: number;
  friendship: number;
  xp: number;
  reaction: string;
}> = {
  BERRY: {
    icon: "🍓",
    label: "เบอร์รีหวาน",
    price: 20,
    friendship: 12,
    xp: 15,
    reaction: "งั่มๆ! อร่อยสดชื่นจังเลย!",
  },
  PUFF: {
    icon: "🧁",
    label: "โปเกมอนพัฟ",
    price: 40,
    friendship: 25,
    xp: 35,
    reaction: "ว้าว! ของโปรดเลย มีความสุขสุดๆ!",
  },
  CAKE: {
    icon: "🎂",
    label: "เค้กฉลองคู่หู",
    price: 80,
    friendship: 50,
    xp: 75,
    reaction: "อร่อยที่สุดในโลก! รักเทรนเนอร์ที่สุดเลย!",
  },
};

export const TREAT_KINDS = Object.keys(BUDDY_TREATS) as TreatKind[];

export function friendshipInfo(points: number) {
  const clamped = Math.max(0, Math.min(FRIENDSHIP_MAX, Math.floor(points)));
  let level: (typeof FRIENDSHIP_LEVELS)[number] = FRIENDSHIP_LEVELS[0];
  for (const entry of FRIENDSHIP_LEVELS) {
    if (clamped >= entry.min) level = entry;
  }
  const next = FRIENDSHIP_LEVELS.find((entry) => entry.hearts === level.hearts + 1) ?? null;
  const span = next ? next.min - level.min : 1;
  const progress = next ? Math.min(100, Math.round(((clamped - level.min) / span) * 100)) : 100;
  return {
    friendship: clamped,
    hearts: level.hearts,
    title: level.title,
    endureChance: level.endureChance,
    endurePercent: Math.round(level.endureChance * 100),
    nextThreshold: next?.min ?? null,
    progress,
  };
}

export function buddyEndureChance(hearts?: number | null) {
  if (!hearts || hearts < 3) return 0;
  return FRIENDSHIP_LEVELS.find((entry) => entry.hearts === hearts)?.endureChance ?? 0;
}

export function clampFriendship(points: number) {
  return Math.max(0, Math.min(FRIENDSHIP_MAX, Math.floor(points)));
}

export function displayBuddyName(name: string, nickname?: string | null) {
  const clean = nickname?.trim();
  return clean ? clean : name;
}

export function buddyGreeting(name: string, hearts: number, thaiHour: number) {
  if (hearts >= 5) {
    if (thaiHour < 11) return `อรุณสวัสดิ์เทรนเนอร์! ${name}พร้อมลุยเคียงข้างเธอทั้งวันเลย 💖`;
    if (thaiHour < 17) return `${name}ดีใจทุกครั้งที่ได้อยู่ด้วยกัน ไปผจญภัยหรือปราบบอสกันไหม! ✨`;
    return `วันนี้เธอเก่งมากเลย! ${name}ภูมิใจในตัวเธอที่สุด อย่าลืมพักผ่อนนะ 🌙`;
  }
  if (hearts >= 3) {
    if (thaiHour < 11) return `อรุณสวัสดิ์! วันนี้มาเก็บดาวด้วยกันนะ ⭐`;
    if (thaiHour < 17) return `${name}พร้อมช่วยเต็มที่! ถ้าลงสนามจะฮึดสู้เพื่อเธอเลย 💪`;
    return `เย็นแล้ว! อย่าลืมตรวจภารกิจวันนี้ก่อนเข้านอนนะ 😊`;
  }
  if (thaiHour < 11) return `สวัสดีตอนเช้า! ลองลูบหัวหรือทำภารกิจกับ${name}กันนะ`;
  if (thaiHour < 17) return `${name}กำลังรอเล่นกับเธออยู่เลย!`;
  return `สวัสดีตอนเย็น! วันนี้สนุกไหม มาคุยกับ${name}ได้นะ`;
}
