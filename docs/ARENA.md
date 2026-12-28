# Arena

Turn-based battles between a child and a parent. The rules live in `shared/` and are used by both the UI and the Worker. The Worker is authoritative: it rolls every random number and computes every hit.

- `shared/battle.ts`: stats, levels, type chart, base damage
- `shared/arena.ts`: battle engine (pure, random source injected), specials, statuses, AI
- `worker/routes/arena.ts`: rooms, joining, team pick, actions, rewards
- `src/components/arena/`: parent lobby, child join/pick, battle view, polling hook

## Stats

Derived from rarity and an archetype picked by primary type, so every character, including new ones, is balanced without hand-tuning.

Base (neutral): HP 100, ATK 20, DEF 10, evade 8%, crit 10%.

| Archetype | Primary types | HP | ATK | DEF | Evade | Crit |
|---|---|---|---|---|---|---|
| 🛡️ tank | Rock, Ground, Steel | ×1.2 | ×0.9 | ×1.5 | 4% | 6% |
| ⚔️ striker | Fire, Fighting, Dragon | ×1.0 | ×1.25 | ×0.8 | 6% | 12% |
| 💨 agile | Electric, Flying, Bug | ×0.85 | ×1.05 | ×0.8 | 16% | 14% |
| 🎯 crit | Psychic, Ghost, Dark | ×0.9 | ×1.1 | ×0.9 | 10% | 20% |
| ⚖️ balanced | everything else | ×1.05 | ×1.0 | ×1.0 | 8% | 10% |

Rarity scales HP/ATK/DEF and adds flat points to evade and crit: COMMON ×1.0/+0, RARE ×1.15/+1, EPIC ×1.3/+2, LEGENDARY ×1.45/+3.

## Type chart

This is the official chart, softened for kids. Each matchup is a step: super effective +1, resisted −1, immune −2. Both defender types' steps are summed, then mapped: +2 → ×2, +1 → ×1.5, 0 → ×1, −1 → ×0.7, ≤−2 → ×0.5. Official cancellations stay neutral (Ice vs Fire/Flying is ×1), and nothing ever does zero damage.

## Damage

`(ATK × 2 − DEF) × type × random 0.9–1.1 × (crit ×1.5)`, minimum 5. Specials multiply that by their power.

## Turns

The child always moves first, then turns alternate. On your turn you pick one:

- ⚔️ **Attack**: can be evaded (defender's evade %, capped at 40%)
- 🌟 **Special**: costs ⚡3, never misses, ×1.6 power (Normal: ×2), plus the type's effect below
- 🛡️ **Guard**: the next hit you take is halved, and you get ⚡+1 extra
- 💥 **Ultimate**: needs a full gauge (100). ×2.2 power, never misses, applies the type's special effect, costs no energy, and resets the gauge. Guard still halves it. The gauge fills +15 per hit you land, +10 per hit you take, and +10 for guarding. That's about one ultimate per side per battle in simulation (median 15 turns, and moving first still wins 55.6%)

Energy: +1 at the end of each of your turns, +1 whenever you're hit, max 5.

| Type | Special | Effect |
|---|---|---|
| Fire | เปลวเพลิง | target 🔥 burn 2 turns (−8% max HP per turn) |
| Poison | พ่นพิษ | target ☠️ poison 3 turns (−6% per turn) |
| Electric | สายฟ้าฟาด | target ⚡ paralyze 2 turns (25% to lose the turn) |
| Ice | ลมหนาว | target ❄️ freeze 2 turns (no evade, ATK −30%) |
| Ghost / Dark | เงาหลอน / จู่โจมมืด | target 😨 fear 2 turns (ATK −20%) |
| Psychic | คลื่นจิต | target 💫 confuse 2 turns (no crit, evade −10) |
| Fighting | หมัดเจาะเกราะ | ignores DEF |
| Grass | ดูดพลัง | heals 50% of the damage |
| Water | คลื่นฟื้นฟู | heals 15% of max HP |
| Fairy | แสงอวยพร | heals 20% and removes bad statuses |
| Dragon | พลังมังกร | self 🐉 ATK +20% for 2 turns |
| Rock / Ground / Steel | หินถล่ม / แผ่นดินไหว / หางเหล็ก | self 🛡️ DEF +50% for 2 turns |
| Flying / Bug | ลมกรด / ฝูงแมลง | self 💨 evade +15 for 2 turns |
| Normal | ทุ่มสุดตัว | ×2 power, self 🎯 DEF −50% for 1 turn |

Statuses tick (burn/poison) and count down at the end of their owner's turn. When a monster faints, the next one in the chosen order comes in. A team that has lost members gets 🔥 last stand (ATK +15%) on its final monster. Teams of 1–2 get HP +20% instead.

## Levels

Each owned monster (`child_characters.level`, `xp`) has an arena level from 1 to 10. Each level above 1 adds 3% HP/ATK/DEF, so a Lv.10 COMMON (+27%) stays just below an EPIC (+30%) and evolving is still worth it. Evolving carries the level and XP over to the new form.

The parent team plays at the child team's average level, rounded down (`parentLevelFor`). It's set when the child starts the battle, and the picker shows it, so fights stay close while leveling up still gives the child a small edge.

Every monster on the child's team gets XP when a room finishes: +30 for a win, +10 for a loss, and +20 more for the winning side's MVP. XP counts for up to 5 rooms per child per Thailand-time day. Going from level L to L+1 takes 50 × L XP (50, 100, …, 450; 2,250 total to reach Lv.10). `arena_rooms.xp_day` is claimed before paying, so a room hands out XP once, and `xp_awards` holds the summary shown on the result screen.

## Effects

Every beat the engine resolves is also recorded as a structured event in `state.events`: `attack`, `special`, `hit`, `miss`, `heal`, `status`, `buff`, `tick`, `guard`, `paralyzed`, `faint`, `switch`, `win`. Each has an increasing `seq`, and only the last 40 are kept. `src/components/arena/usePlayback.ts` plays events newer than the last one seen, one at a time:

| Event | Effect |
|---|---|
| attack | attacker lunges toward the other side |
| special | move-name banner, type-colored screen flash, type icon projectile |
| hit | defender shakes and flashes red, a floating −N, the HP bar drains with a trailing chip, and floats for advantage ×1.5 / resisted ×0.7 / guard |
| crit | "CRITICAL!", screen shake, phone vibration |
| miss | defender dodges sideways, "MISS 💨" |
| heal / buff / status / tick | glow, floating +N or the status icon |
| guard | a shield bubble |
| faint / switch | the fallen monster drops and greys out, the next one pops in |
| win | confetti for the winner's screen |

During playback, the cards show the HP and active monster of that moment, the battle log holds the previous lines so it doesn't spoil the outcome, and action buttons stay disabled. Sounds are synthesized with Web Audio (no asset files), and the 🔊/🔇 toggle is remembered per device. `prefers-reduced-motion` turns the animations off.

## เมก้าวิวัฒนาการ

เมื่อสมาชิกที่รองรับอยู่หน้าสนาม จะเห็นชื่อร่าง ธาตุ และโบนัสให้เลือกก่อนใช้ ผู้เล่นแต่ละฝั่งแปลงได้ 1 ครั้งต่อการต่อสู้ ใช้ 1 เทิร์น ฟรี และคงร่างเมื่อสลับตัว คืนร่างเมื่อจบการต่อสู้หรือขึ้นรอบใหม่ของทัวร์นาเมนต์ ร่างและโบนัสอยู่ในผลการต่อสู้เท่านั้น ตัวที่สะสมไว้และเลข Pokédex ใช้ร่างเดิม

รองรับ **96 ร่างจาก 87 โปเกมอน** จากเกมหลักและ Pokémon Legends: Z-A พร้อม Mega Dimension รวม Tatsugiri ทั้งสามร่างและ Magearna ทั้งสองสี Meowstic ทั้งสองเพศใช้ข้อมูลร่างเมก้าชุดเดียวกัน ส่วน Primal Groudon และ Primal Kyogre เป็น Primal Reversion และอยู่นอกชุดเมก้า [Pokémon Legends: Z-A](https://legends.pokemon.com/en-us/mega-pokemon) · [Mega Dimension](https://legends.pokemon.com/en-gb/news/mega-dimension-launch)

เปิดตัวกรอง **💎 เมก้า** ในสมุดสะสมแล้วแตะการ์ดเพื่อดูภาพและธาตุของแต่ละร่าง ทั้ง Arena และผจญภัยแสดงภาพตัวอย่างก่อนเลือก และเปลี่ยนภาพพร้อมชื่อเมื่อถึงจังหวะแปลงร่าง หากภาพจากภายนอกโหลดไม่ได้จะเห็นภาพร่างปกติชั่วคราว เกมใช้เลข Pokédex เดิมเป็นเงื่อนไขสำหรับ Floette และ Zygarde ส่วนโบนัสโจมตีและป้องกันใช้กติกาของเกมนี้

รายชื่อ ธาตุ และรหัสภาพใน `shared/mega-catalog.json` อ้างอิงข้อมูล `is_mega` ของ PokéAPI ที่รุ่น `acf7a9d3` โดยรวม Meowstic ที่เหมือนกันเป็นตัวเลือกเดียว ภาพอ้างถึง [PokéAPI Sprites](https://github.com/PokeAPI/sprites/tree/d7b009d97244ac1454f6ef44ed808ad5b9f8edab/sprites/pokemon/other/official-artwork) เมื่อเพิ่มข้อมูลให้ตรวจชุด `test/mega.test.ts` และตรวจเลข Pokédex กับรหัสภาพด้วย production smoke

คำสั่งใช้ endpoint action เดิมโดยส่ง `{ version, action: "MEGA", target }` โดย `target` เป็นลำดับร่างเริ่มจาก 0 หากมีร่างเดียว API จะรับคำสั่งที่ละ `target` ด้วย เซิร์ฟเวอร์ตรวจตา ร่างที่เลือก และสิทธิ์ของทีมจากสถานะการต่อสู้

## Dynamax และ Gigantamax

- **Dynamax** ใช้ได้กับโปเกมอน 665 ตัว รวม 661 ตัวจาก *Sword & Shield* และภาคเสริม กับอีก 4 ตัวจาก *Masters EX* ได้แก่ Hisuian Electrode, Breloom, Camerupt และ Eelektross Zacian, Zamazenta และ Eternatus ไม่อยู่ในรายการ ภาพ Dynamax ใช้ร่างต้นทางพร้อมขยายขนาดและเอฟเฟกต์เมฆ [กติกาต้นฉบับ](https://swordshield.pokemon.com/en-gb/gameplay/pokemon-become-huge-dynamax/) · [รายชื่อ Masters EX](https://www.serebii.net/pokemonmasters/dynamax.shtml)
- **Gigantamax** ใช้ได้กับ 32 ตัว มี 34 ตัวเลือกเมื่อนับ Urshifu ทั้งสองสไตล์และ Toxtricity ทั้งสองแบบที่หน้าตาเหมือนกัน ภาพเฉพาะร่างอ้างถึง PokéAPI Sprites และท่า G-Max ใช้ชื่อกับธาตุจากเกมต้นฉบับ [Urshifu สองสไตล์](https://swordshield.pokemon.com/en-gb/expansionpass/pokemon/gigantamax-urshifu/)
- ในเกมนี้ทีมมีสิทธิ์แปลงร่างหนึ่งครั้งต่อการต่อสู้ร่วมกันระหว่าง Mega, Dynamax, Gigantamax และเทรา เมื่อขยายร่าง เกมใช้ท่า Max ทันทีและเพิ่ม HP สูงสุด 50% เป็นเวลา 3 ตาของฝ่ายนั้นโดยนับตาที่เปิดใช้ ระหว่างนั้นใช้ Max Move หรือ Max Guard ได้ เมื่อหมดเวลา สลับตัว หรือจบไฟต์ จะคืน HP ตามสัดส่วน ท่า Max ใช้ค่าความแรงและผลธาตุของระบบต่อสู้เดิม
- เลือกตัวกรอง **Dynamax** หรือ **Gigantamax** ในสมุดสะสมแล้วแตะการ์ดเพื่อดูภาพและท่า ใน Arena และผจญภัยเปิดเมนูร่างยักษ์เมื่อโปเกมอนอยู่หน้าทีม

ข้อมูล `shared/dynamax-species.json` เทียบรายชื่อ *Sword & Shield* รวมตัวโอนเข้ากับ PokéAPI version group 20 และเพิ่มตัวที่ใช้ได้จาก *Masters EX* ส่วน `shared/gigantamax-catalog.json` อ้างอิง PokéAPI รุ่น `acf7a9d3` โดยใช้รหัสภาพจาก PokéAPI Sprites รุ่น `d7b009d9` การแปลงร่างอยู่ใน JSON ของไฟต์และไม่เปลี่ยนตัวสะสม

## เทราสตัล (Terastallization)

- เปิดเมนู **💠 เทราสตัล** ตอนถึงตาของคุณ เลือกได้ครบ 18 ธาตุปกติและ Stellar สำหรับโปเกมอนทุกตัว การแปลงใช้ 1 เทิร์นและไม่เสียพลัง ร่างนี้คงอยู่ตลอดไฟต์แม้สลับตัว และเริ่มเลือกใหม่ได้เมื่อขึ้นรอบใหม่ในทัวร์นาเมนต์ [Terastal ใน Pokémon Scarlet และ Violet](https://press.pokemon.com/en-CA/NEW-DETAILS-REVEALED-FOR-POKEMON-SCARLET-AND-POKEMON-VIOLET-INCLUDING-) · [Stellar ใน The Indigo Disk](https://press.pokemon.com/en-CA/The-Hidden-Treasure-of-Area-Zero-Part-2-The-Indigo-Disk-DLC-for-Pokemo)
- ในเกมนี้เทราธาตุปกติจะเปลี่ยนธาตุป้องกันเป็นธาตุที่เลือก และเพิ่มความแรง 20% ให้ท่าธาตุนั้น ส่วน Stellar คงธาตุป้องกันเดิมและให้โบนัส 20% เมื่อใช้ท่าโจมตีครั้งแรกของแต่ละธาตุ
- เมื่อแปลงร่างจะได้ท่า **Tera Blast** เพิ่ม ใช้พลังเท่าท่าพิเศษและโจมตีตามธาตุเทราที่เลือก ถ้าเลือก Stellar ท่านี้เป็นกลางกับคู่ต่อสู้ทั่วไปและได้เปรียบ ×2 เมื่ออีกฝ่ายแปลงเทราแล้ว
- ใช้ endpoint action เดิมกับ `{ version, action: "TERA", target }` โดย `target` เป็นตำแหน่ง 0–18 ใน `TERA_TYPES` ส่วน `TERA_BLAST` ส่งได้โดยละ `target` ทั้งธาตุและโบนัสที่ใช้แล้วจะเก็บอยู่ในสถานะไฟต์

## สุ่มคนเริ่มและบล็อกตัวละครในห้องดวล

- เมื่อเด็กยืนยันทีมในห้องที่ผู้ปกครองเล่นเอง เซิร์ฟเวอร์สุ่มให้ทั้งสองฝ่ายมีโอกาสเริ่มก่อนเท่ากัน ผลอยู่ใน `state.firstTurn` และบันทึกการต่อสู้ รอบจะเพิ่มเมื่อทั้งสองฝั่งเล่นครบคนละตา
- ผู้ปกครองเลือกบล็อกได้ 0–5 ตัวในห้องดวล ค้นได้ด้วยชื่อหรือเลข Pokédex เด็กเห็นรายชื่อและเลือกตัวที่ถูกบล็อกไม่ได้ ผู้ปกครองยังใช้ตัวเหล่านั้นในทีมตัวเองได้ และแก้รายการได้จนกว่าเด็กจะยืนยันทีมสำเร็จ
- ส่ง `blockedCharacterIds` ตอนสร้างห้องหรือใช้ `POST /api/arena/rooms/:code/blocks` พร้อม `version` และรายการใหม่ทั้งหมด Worker ตรวจสิทธิ์ผู้เปิดห้อง รหัสจากแค็ตตาล็อก และบังคับรายการบล็อกเมื่อเด็กส่งทีม

### Hype

- **Intro:** both teams slide in for a VS reveal, then a 3-2-1 **FIGHT!** countdown, once per room per device (sessionStorage). Actions are locked until it ends
- **Commentary:** callouts during playback, for crits, ×2 advantage, a dodge, 3 hits in a row, surviving at ≤10% HP ("เกือบไปแล้ว!!"), the last monster coming in, an ultimate, and a comeback win with the last monster against a team of 2+ ("พลิกเกม!!!")
- **Danger:** when your active monster is at ≤25% HP, a pulsing red vignette, a blinking HP bar, and a heartbeat sound
- **Ultimate cut-in:** a type-colored diagonal band with the monster's art and the move name
- **Emoji reactions:** 8 emojis, sent with `POST /api/arena/rooms/:code/emote`. They're stored in `arena_rooms.emotes` with their own `emote_seq` (migration 0013), so they never bump the battle `version`. Each side can send one per second, and the last 10 are kept. Polling re-renders when either `version` or `emote_seq` changes

### Strategy

- **Field:** rolled when the room is created (`arena_rooms.weather`) and shown while picking. The attacker's primary type gets ×1.2 when boosted or ×0.8 when weakened. It re-rolls to a different field every 4 rounds, with a `weather` event
  - 🌤️ Clear: no effect
  - ☀️ Sun: Fire+, Water−
  - 🌧️ Rain: Water+, Fire−
  - ⛈️ Storm: Electric/Flying+
  - ❄️ Snow: Ice+, Grass−
  - 🏜️ Sand: Rock/Ground/Steel+, Electric−
- **Combos:** a Water hit leaves 💧 WET and a Grass hit leaves 🌿 GRASSY for 2 turns. Then:
  - WET + Electric = ⚡💧 ช็อตไฟฟ้า ×1.3
  - FREEZE + Rock/Fighting/Steel = ❄️💥 แตกกระจาย, a guaranteed crit
  - GRASSY + Fire = 🌿🔥 ไฟลาม, ×1.1 plus burn
  - BURN + Flying = 🔥🌪️ พายุไฟ ×1.3
  - The mark is consumed, except burn. The UI hints when a combo is ready
- **Switch:** `{ action: "SWITCH", target }` takes the turn to bring in a living bench monster, and works even while paralyzed. The AI switches away from a ×1.5 threat 30% of the time
- **Items:** the child may carry one item, picked with the team (`item` on `POST .../team`):
  - 🧪 potion: heal 30%, 60 points
  - 🔋 ether: ⚡+2, 50 points
  - ✨ cleanse: clear bad statuses + heal 10%, 40 points
  - Using it takes the turn. It's paid only when used, once per room (`ARENA_ITEM` in the unique ledger index), and the balance is checked first

Simulation with all of this (AI vs AI, random fields): median 15 turns, first mover 57%, about 1.3 field changes per battle.

### Arenas and field events

- **Themes:** the parent picks one when creating a room (or 🎲 random). It's stored in `arena_rooms.theme` (migration 0015) and sets a backdrop, the weather pool, and one house rule:
  - 🌋 Volcano: every 3 rounds lava hits non-Fire actives for 5%
  - 🌊 Beach: Water heals 3% at the end of its turn
  - 🌲 Forest: Grass/Bug +8 evade
  - 🏔️ Snow peak: a 10% chance a hit freezes for 1 turn
  - 🌌 Space: +10 evade for all, specials cost ⚡2, the weather stays clear
  - 🏟️ Stadium: a crit or super-effective hit gets a crowd cheer, ult +10
- **Animated weather:** rain, storm (with lightning flashes), snow, sand streaks, and a sun glow drawn over the stage. Turned off under reduced motion
- **Field events:** from round 3, a 20% chance each round, at most 2 per battle. Each one has its own animation:
  - ☄️ meteor: 10% to a random side
  - ⚡ lightning: 12% to any WET active, otherwise it misses
  - 🌈 rainbow: both heal 10%
  - 🎁 gift: ⚡+2 and ult +30 to the side with less total HP
- Hazards can knock a monster out, and even end the battle

Simulation per theme (1,000 AI battles each): median 15–16 turns everywhere, about 1.1 field events per battle, first mover 55–58% (Space 60%).

## Rooms

1. A parent creates a room (`POST /api/arena/rooms`) with a difficulty, a prize (0–200) and optionally "let the system play". The server rolls a random 3-monster parent team and a 4-digit code. In a duel the parent can instead pick 1–3 monsters in fighting order (`parentTeam: [characterId, ...]`), from any active character the difficulty allows (`GET /api/arena/characters?difficulty=`). Tournaments always roll their teams.
   - EASY: COMMON/RARE, stats ×0.85
   - NORMAL: no LEGENDARY, ×1.0
   - HARD: anything, ×1.1
2. A child in one of the parent's families joins with the code (`POST /api/arena/rooms/:code/join`) and sees the parent team and types.
3. The child picks 1–3 owned monsters in order (`POST .../team`) and the battle starts.
4. Each side acts on its turn (`POST .../action` with `{ version, action }`). A stale `version` or an out-of-turn action gets a 409. With "let the system play", the AI answers in the same request.
5. Both screens poll `GET /api/arena/rooms/:code` every 1.5 s. `GET /api/arena/rooms/current` resumes an open room after a reload.

Rewards: the child gets the prize for a win or +10 for a loss, on up to 3 rooms per Thailand-time day. The payout is an `EARN` ledger row with `reference_type = 'ARENA'`, and the unique reference index makes it pay once per room.

## History

`GET /api/arena/history` (child: their own; parent: `?childId=` for a child in one of their families) summarizes the child's last 100 finished rooms against any parent:
- totals and win rate
- current and best win streak
- win-loss per difficulty
- the top 3 monsters by wins, then damage (battles, wins, total damage, MVP count)
- the latest 20 rooms with both teams, rounds, MVP and reward

Children see it under the code entry on the Arena screen. Parents see it in the Arena tab, with a picker when they have more than one child.

## Tournament

A parent can create a room with `mode: "TOURNAMENT"` and a difficulty: three rounds in a row against the system (it always plays the opponents). The room keeps the chosen difficulty; each round's opponents come from `TOURNAMENT_LEVELS` in `shared/progression.ts`:

| Difficulty | 🥊 รอบคัดเลือก | ⚔️ รอบรองชนะเลิศ | 👑 รอบชิงชนะเลิศ |
|---|---|---|---|
| EASY | COMMON/RARE ×0.75, Lv +0 | COMMON/RARE ×0.8, Lv +0 | no LEGENDARY ×0.85, Lv +1 |
| NORMAL | COMMON/RARE ×0.75, Lv +0 | no LEGENDARY ×0.8, Lv +1 | anything ×0.9, Lv +2 |
| HARD | no LEGENDARY ×0.8, Lv +1 | anything ×0.9, Lv +1 | anything ×0.95, Lv +2 |

Levels are above the child team's average level.

- The child sees all three opponent teams before picking, and plays the whole tournament with one team.
- Between rounds every monster heals 60% of max HP (fainted ones come back at 60%) and statuses clear. The ultimate gauge, the carried item, damage dealt, and the tallies carry over.
- Each round has a new random arena (the parent picks the first one).
- After a won round the room stays in `BATTLE` with `state.winner = "CHILD"`; the child calls `POST /api/arena/rooms/:code/next` to start the next round. Rewards, XP, and scoring happen once, when the tournament ends.
- Champion: the prize (0–200). Knocked out: +10 per round reached. XP gets +10 per round cleared.
- Balance (AI vs AI, 2,000 runs each), champion rate for a Lv.1 COMMON/RARE team / a Lv.3 team with EPICs / a Lv.5 team with anything: EASY 48% / 65% / 70%, NORMAL 22% / 41% / 46%, HARD 7% / 18% / 24%. With the duel stats (×0.85/1.0/1.1) and a 50% heal NORMAL was 1–6%.

## Rank, achievements, and arena quests

Every finished room is scored once (`arena_rooms.results` is the guard) after rewards and XP. The rules live in `shared/progression.ts`.

**Rank** (`children.arena_rp`):

| Tier | From | First-time bonus |
|---|---|---|
| 🥉 บรอนซ์ | 0 RP | – |
| 🥈 ซิลเวอร์ | 100 | 50 |
| 🥇 โกลด์ | 250 | 100 |
| 💎 ไดมอนด์ | 500 | 150 |
| 👑 มาสเตอร์ | 900 | 200 |

- Duel win: EASY +15, NORMAL +25, HARD +35. Loss: −8, but never below the floor of the child's current tier.
- Tournament: per round cleared EASY +10 / NORMAL +15 / HARD +20, then the title EASY +20 / NORMAL +30 / HARD +45, or −8 for being knocked out.
- Rank points only count on rooms that also earned XP (5 per day), so easy rooms can't be farmed.
- The bonus is paid once per tier ever (`reference_type = 'ARENA_RANK'`).

**Achievements** (`arena_achievements`, paid once each with `reference_type = 'ACHIEVEMENT'`): ชัยชนะแรก, 10 and 50 wins, 3 and 7 win streaks, a HARD duel win, a flawless win with 3 monsters, a comeback with the last monster under 25% HP, finishing with an ultimate, 3 combos in one room, winning in all 6 arenas, a Lv.10 monster, and a tournament title. Wins and streaks count from the child's whole history, so older wins count the next time a room finishes.

**Arena quests**: three per child per Thailand-time day, picked by a hash of child id + day from: play 2 rooms, win 1, win NORMAL+ or a tournament, 2 ultimates, 1 combo, 5 super-effective hits, 3 crits, 1 switch. Progress adds up over today's scored rooms using the battle tallies (`state.tally`). A quest pays when a room finishes and completes it (`reference_type = 'ARENA_QUEST'`, one per quest per day).

`GET /api/arena/profile` (child: their own; parent: `?childId=`) returns the rank, all achievements with unlock times, and today's quests with progress. The finished room's view includes `results` (rank change, rank-ups, new achievements, completed quests) for the result card.

## Balance check (simulation, AI vs AI, 2,000 battles each)

| Scenario | Result |
|---|---|
| Random COMMON 3v3 length | median 17 turns (p10 13, p90 22) |
| Moving first | 55% win |
| Kid counter-picks from all COMMONs vs random COMMONs | 91% win |
| Kid counter-picks from a random 8-monster collection, NORMAL | 57% win |
| Random kid team (COMMON/RARE): EASY / NORMAL / HARD(×1.15) | 75% / 34% / 10% |

HARD was eased to ×1.1 after that run. Reading the parent's types and picking counters is the main skill, and it clearly pays off.
