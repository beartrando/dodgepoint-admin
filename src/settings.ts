/** Параметры боя — BattleSettings из контракта battle.proto; чего нет — настройка сервера. */
export type Settings = {
    bonusWeights?: BonusWeight[];
    /** Остальные параметры (TASK-199): имя → число. */
    tuning?: Record<string, number>;
    [name: string]: number | boolean | string | string[] | BonusWeight[] | Record<string, number> | undefined;
    /** Песни (TASK-254): «альбом/песня». */
    musicTracks?: string[];
};

type BonusWeight = {kind: string; weight?: number};

type Field = {name: string; label: string; hint?: string} & (
    | {type: "number"; min: number; max: number; integer?: boolean}
    | {type: "boolean"}
    | {type: "tracks"}
);

/** Число из tuning: имя с точкой. */
const num = (name: string, label: string, min: number, max: number, hint?: string, integer = false): Field =>
    ({name, label, type: "number", min, max, integer, ...(hint ? {hint} : {})});

/** Отмеченные песни в значении формы. */
export const tracksOf = (value: string): string[] => value.split(",").filter(Boolean);

/** Пределы проверяет и сервер: matchmaking, battle-settings.ts и tuning.ts. */
export const GROUPS: Array<{title: string; fields: Field[]; extra?: boolean}> = [
    {
        title: "Вход и арена",
        fields: [
            {name: "startSwords", label: "Мечей на входе", hint: "0 — вход стрелком", type: "number", min: 0, max: 1000, integer: true},
            {name: "startLives", label: "Жизней на входе", type: "number", min: 1, max: 1000, integer: true},
            {name: "arenaSize", label: "Диаметр арены", type: "number", min: 500, max: 20000},
            {name: "speed", label: "Скорость боя", hint: "0.1 — вдесятеро медленнее", type: "number", min: 0.01, max: 1},
            {name: "botCircleRadius", label: "Круг для ботов, радиус", hint: "0 — боты ходят по всей арене", type: "number", min: 0, max: 10000, integer: true},
        ],
    },
    {
        title: "Музыка",
        fields: [
            {name: "musicTracks", label: "Песни", hint: "в каждом бою — случайная из отмеченных, по кругу до конца боя", type: "tracks"},
        ],
    },
    {
        title: "Мечи",
        fields: [
            {name: "swordsOnly", label: "Только мечи", type: "boolean"},
            {name: "swordsReflectFromWalls", label: "Отскакивают от стен", type: "boolean"},
            {name: "swordsBreakOnWalls", label: "Ломаются о стены", hint: "действует только без отскока", type: "boolean"},
        ],
    },
    {
        title: "Что в лутбоксе, веса",
        fields: [
            {name: "lootBonus", label: "Бонус", type: "number", min: 0, max: 1000},
            {name: "lootWeapon", label: "Оружие", type: "number", min: 0, max: 1000},
            {name: "lootSwords", label: "Мечи", type: "number", min: 0, max: 1000},
        ],
    },
    {
        title: "Бонусы, веса",
        fields: ([
            ["BONUS_HEART", "Жизни"], ["BONUS_SPEED", "Скорость"], ["BONUS_SHIELD", "Щит"], ["BONUS_MAGNET", "Магнит"],
            ["BONUS_SWORD", "+1 меч"], ["BONUS_BLAST", "Временный апгрейд"], ["BONUS_FIRE_RATE", "Быстрое вращение"],
            ["BONUS_MULTISHOT", "Рост"], ["BONUS_WEAPON_BOOST", "Усиление мечей"],
            ["BONUS_VIEW", "Угол обзора"], ["BONUS_INVISIBILITY", "Невидимость"], ["BONUS_DASH", "Рывок"], ["BONUS_SENSE", "Чутьё"],
            ["BONUS_TRAP", "Капкан"], ["BONUS_HASTE", "Скорость ударов"],
        ] as const).map(([name, label]) => ({name, label, type: "number", min: 0, max: 1000})),
    },
    {
        title: "Разрушить базу",
        fields: [
            num("bases.teams", "Команд, у каждой своя база", 0, 4, "2–4; меньше двух — обычный бой. Только для нового боя, не по умолчанию", true),
            num("bases.health", "Прочность базы", 1, 1000000, "обычный меч отнимает 1, «меч» навсегда — 2", true),
            num("bases.radius", "Радиус базы", 50, 500),
            num("bot.baseSwords", "Боты идут на чужую базу, когда мечей не меньше", 1, 1000, undefined, true),
        ],
    },
    {
        title: "Игрок",
        extra: true,
        fields: [
            num("participant.maxSpeed", "Скорость, ед/с", 10, 1000),
            num("participant.startTime", "Разгон до полной скорости, с", 0, 10),
            num("participant.stopTime", "Остановка без ввода, с", 0, 10),
            num("participant.invulnerability", "Неуязвимость после удара, с", 0, 60),
            num("participant.spawnInvulnerability", "Неуязвимость на входе, с", 0, 60),
            num("participant.growth", "Рост за каждый ряд мечей, доля", 0, 1, "0.1 — на 10 % больше; 0 — не растёт"),
            num("participant.startWithBlades", "Вход сразу с апгрейдом", 0, 1, "1 — да, 0 — нет", true),
        ],
    },
    {
        title: "Пули",
        extra: true,
        fields: [
            num("shot.speed", "Скорость пули, ед/с", 50, 5000, "дальность от неё не меняется"),
            num("shot.range", "Дальность пули и лазера, ед", 50, 5000),
            num("shot.damage", "Урон выстрела", 1, 1000, "столько же добавляет каждое усиление", true),
        ],
    },
    {
        title: "Ближний бой (Shadow Commandos Zone)",
        extra: true,
        fields: [
            num("melee.damage", "Урон удара без усилений", 1, 1000, "каждое усиление добавляет 1", true),
            num("melee.crit", "Удар, которого не видят, сильнее, раз", 1, 100, undefined, true),
            num("melee.interval", "Пауза между ударами, с", 0.1, 60),
            num("melee.gap", "Удар достаёт на просвет между бойцами, ед", 0, 200),
            num("melee.viewAngle", "Конус обзора, градусов", 10, 360),
            num("melee.turnSpeed", "Поворот взгляда, градусов в секунду", 10, 3600),
            num("melee.respawn", "Возвращение после выбывания через, с", 0.1, 60),
            num("melee.duration", "Длина боя, с", 0, 3600, "0 — бесконечный"),
            num("melee.drop", "Доля усилений, которая выпадает из выбывшего", 0, 1),
            num("melee.backward", "Идёт спиной вперёд: доля скорости", 0.1, 1, "0,67 — в полтора раза медленнее, 1 — без замедления; обзор тот же"),
            num("melee.edge", "Урон по краю обзора, доля", 0, 1, "чем точнее наведён, тем ближе к полному"),
            num("melee.haste", "Лутбокс «скорость»: удары чаще на долю", 0, 5),
            num("melee.maxLives", "Жизней не больше", 1, 1000, undefined, true),
            num("melee.maxPower", "Усилений ножа не больше", 0, 1000, undefined, true),
            num("melee.maxShields", "Щитов не больше", 0, 1000, "0 — без предела", true),
            num("melee.shieldGlow", "Свечение щитов: коэффициент", 0.1, 100, "свечение меняется на 1, 2, 3, 5, 8, 13… щитах, умноженных на него"),
            num("melee.growth", "Боец больше за каждую лишнюю жизнь, доля", 0, 1),
            num("melee.maxGrowth", "Боец больше не более чем, раз", 1, 5),
            num("melee.reach", "Нож достаёт дальше за каждое усиление, ед", 0, 50),
            num("loot.bonuses.View.strength.Common", "Лутбокс «угол обзора», градусов", 10, 360),
            num("loot.bonuses.View.duration", "Угол обзора, длится, с", 0.1, 3600),
            num("loot.bonuses.Invisibility.duration", "Невидимость, длится, с", 0.1, 3600),
            num("loot.bonuses.Dash.strength.Common", "Рывок, быстрее в раз", 0.1, 10),
            num("loot.bonuses.Dash.duration", "Рывок, длится, с", 0.1, 3600),
            num("loot.bonuses.Sense.strength.Common", "Чутьё, радиус", 0, 5000),
            num("loot.bonuses.Sense.duration", "Чутьё, длится, с", 0.1, 3600),
            num("loot.bonuses.Trap.strength.Common", "Капкан держит, с", 0.1, 60),
            num("loot.bonuses.Trap.duration", "Капкан лежит, с", 0.1, 3600),
            num("melee.traps", "Ловушек-вспышек на 1000×1000 ед", 0, 20, "0 — нет; наступившего видят все"),
            num("loot.bonuses.Reveal.strength.Common", "Наступившего на вспышку видят, с", 0.1, 60),
        ],
    },
    {
        title: "Бой на мечах",
        extra: true,
        fields: [
            num("swords.upgradeRows", "Полных рядов для апгрейда и победы", 1, 8, undefined, true),
            num("swords.kindEdge", "Камень, ножницы, бумага: сильный сильнее, раз", 0, 1000, "0 — бьёт всегда и урона не получает; 1 — равны", true),
            num("swords.upgradeEdge", "Мечи сильнее рук, раз", 0, 1000, "0 — бьют всегда и урона не получают; 1 — равны", true),
            num("swords.damage", "Урон меча", 0, 1000, "жизней за удар"),
            num("swords.hitInterval", "Повтор удара при касании, с", 0.05, 60),
            num("swords.regenTime", "Починка меча, с", 0.1, 3600),
            num("swords.drop", "Вероятность «+1» со сломанного меча", 0, 1, "от 0 до 1"),
            num("swords.dropDistance", "Как далеко вылетает «+1»", 0, 1000),
        ],
    },
    {
        title: "Ряды мечей",
        extra: true,
        fields: [
            num("swords.health", "Здоровье меча", 0.1, 1000),
            num("swords.speed", "Вращение первого ряда, оборотов в секунду", 0.01, 2),
            num("swords.rowSpin", "Каждый следующий ряд быстрее, раз", 0.5, 2.5),
            num("swords.rowFirst", "Мечей в первом ряду", 1, 100, undefined, true),
            num("swords.rowGrowth", "В каждом следующем больше, раз", 1.5, 4),
            num("swords.length", "Длина меча, ед", 5, 500),
            num("swords.rowSize", "Длина в каждом следующем ряду, доля", 0.3, 1, "0.6 — на 40 % короче"),
            num("swords.radius", "Половина толщины меча, ед", 1, 100),
            num("swords.orbit", "Первый ряд от игрока, ед", 0, 500),
            num("swords.rowShift", "Остальные ряды ближе к игроку на, ед", 0, 200),
            num("swords.rowSlow", "Замедление за полный ряд, доля", 0, 0.9, "0.1 — на 10 % медленнее"),
        ],
    },
    {
        title: "Появление лутбоксов",
        extra: true,
        fields: [
            num("pickup.spawnInterval", "Новый лутбокс раз в, с", 0, 60, "0 — лутбоксов нет; для арены диаметром 2000, на большей чаще"),
            num("pickup.mergeDistance", "Объединять ближе, ед", 0, 500, "0 — не объединять"),
            num("pickup.density", "Плотность, штук на 1000×1000 ед", 0, 10000, "на участке гуще — объединяются и далёкие, реже — снова только близкие; 0 — всегда только близкие"),
        ],
    },
    {
        title: "Сила бонусов",
        extra: true,
        fields: [
            num("loot.arena.speed", "Ускорение, раз", 0.1, 10),
            num("loot.bonuses.Speed.duration", "Ускорение, длится, с", 0.1, 3600),
            num("loot.bonuses.Shield.duration", "Щит (неуязвимость), длится, с", 0.1, 3600),
            num("loot.arena.magnet", "Радиус магнита", 0, 5000),
            num("loot.bonuses.Magnet.duration", "Магнит, длится, с", 0.1, 3600),
            num("loot.magnetSpeed", "Скорость притяжения, ед/с", 0, 2000),
            num("loot.bonuses.Blast.duration", "Временный апгрейд, длится, с", 0.1, 3600),
            num("loot.arena.spin", "Быстрое вращение, раз", 0.1, 10),
            num("loot.bonuses.FireRate.duration", "Быстрое вращение, длится, с", 0.1, 3600),
            num("loot.bonuses.Multishot.duration", "Рост, длится, с", 0.1, 3600, "каждый лутбокс — как ещё один ряд мечей"),
            num("loot.arena.power", "Усиленные мечи сильнее, раз", 0.1, 1000, "против чужих мечей; урон игрокам прежний"),
            num("loot.arena.powerDuration", "Усиление, длится, с", 0.1, 3600),
        ],
    },
    {
        title: "Боты: вход и выход",
        extra: true,
        fields: [
            num("bot.joinDelay", "Первый входит через, с", 0, 60, "после создания боя"),
            num("bot.joinInterval", "Следующий — ещё через, с", 0, 10, "0 — все сразу"),
            num("bot.startSwords", "Мечей у бота на входе", 0, 1000, "не задано — как у всех", true),
            num("bot.startLives", "Жизней у бота на входе", 1, 1000, "не задано — как у всех", true),
            num("bot.rejoin", "Возвращаются после выбывания", 0, 1, "1 — да, 0 — нет, и замены им не будет", true),
            num("bot.rejoinDelay", "Возврат после выбывания через, с", 0, 600),
            num("bot.leave", "Уходят, освобождая место", 0, 1, "1 — да, 0 — нет. Из приватного боя не уходят никогда", true),
            num("bot.leaveFrom", "Уходят, когда участников не меньше", 2, 200, "вместе с ботами", true),
            num("bot.leaveInterval", "Решают, уйти ли, раз в, с", 1, 600, "уходят по одному, чем теснее, тем чаще"),
        ],
    },
    {
        title: "Поведение ботов",
        extra: true,
        fields: [
            num("bot.smartShare", "Доля умных", 0, 1, "от 0 до 1; остальные — простые"),
            num("bot.collectorShare", "Доля собирателей", 0, 1, "от 0 до 1"),
            num("bot.view", "Обзор, ед", 50, 5000),
            num("bot.dangerDistance", "Уходить от сильного ближе, ед", 0, 5000),
            num("bot.sway", "Ближний бой: неточность курса и взгляда, до градусов", 0, 90, "0 — идут и смотрят точно на цель"),
            num("bot.reaction", "Ближний бой: опаздывают с решением до, с", 0, 5),
            num("bot.weakRatio", "Слабый — мечей не больше доли своих", 0, 10),
            num("bot.rivalRows", "Нападать на лидера с рядов", 0, 8, "0 — не трогать", true),
            num("bot.rivalMinSwords", "…если своих мечей не меньше", 0, 1000, undefined, true),
            num("bot.rivalMinLives", "…и жизней не меньше", 0, 1000),
            num("bot.wallMargin", "Держаться от стены, ед", 0, 5000),
            num("bot.throttleMin", "Наименьшая скорость, доля", 0, 1),
            num("bot.turnRate", "Поворот, градусов в секунду", 1, 3600),
            num("bot.smartTurnRate", "Поворот умного у цели, градусов в секунду", 1, 3600),
            num("bot.wanderAngle", "Смена курса, до градусов", 0, 180),
        ],
    },
];

export const FIELDS = GROUPS.flatMap(group => group.fields);

/** Значения формы; пустая строка — не задано. */
export type Values = Record<string, string>;

const isBonus = (name: string) => name.startsWith("BONUS_");
const isTuning = (name: string) => name.includes(".");

export function toValues(settings: Settings): Values {
    const values: Values = {};

    for (const {name} of FIELDS) {
        const bonus = settings.bonusWeights?.find(item => item.kind === name);
        // Нулевой вес в JSON не приходит.
        const value = bonus ? bonus.weight ?? 0 : isTuning(name) ? settings.tuning?.[name] : settings[name];

        if (value !== undefined) values[name] = String(value);
    }

    return values;
}

/** Число из поля; запятая — тоже разделитель. */
export function parseNumber(label: string, text: string, min: number, max: number, integer = false): number {
    const value = Number(text.trim().replace(",", "."));

    if (!text.trim() || !Number.isFinite(value) || value < min || value > max || integer && !Number.isInteger(value)) {
        throw new Error(`${label}: нужно ${integer ? "целое " : ""}число от ${min} до ${max}`);
    }

    return value;
}

/** Отдельный режим: в параметрах по умолчанию его быть не может (TASK-209). */
export const MODE = ["bases.teams"];

/** Без перечисленных полей. */
export const without = (values: Values, names: string[]): Values =>
    Object.fromEntries(Object.entries(values).filter(([name]) => !names.includes(name)));

export function toSettings(values: Values): Settings {
    const settings: Settings = {};
    const bonusWeights: BonusWeight[] = [];
    const tuning: Record<string, number> = {};

    for (const field of FIELDS) {
        const text = values[field.name] ?? "";

        if (!text.trim()) continue;

        if (field.type === "boolean") {
            settings[field.name] = text === "true";
        } else if (field.type === "tracks") {
            settings.musicTracks = tracksOf(text);
        } else {
            const value = parseNumber(field.label, text, field.min, field.max, field.integer);

            if (isBonus(field.name)) bonusWeights.push({kind: field.name, weight: value});
            else if (isTuning(field.name)) tuning[field.name] = value;
            else settings[field.name] = value;
        }
    }

    return {...settings, ...(bonusWeights.length ? {bonusWeights} : {}), ...(Object.keys(tuning).length ? {tuning} : {})};
}

export const show = (value: string): string => value === "true" ? "да" : value === "false" ? "нет" : value;

export const ARENAS: Record<string, string> = {
    ARENA_OPEN: "без колонн",
    ARENA_COLUMN: "колонна в центре",
    ARENA_COLUMNS: "колонны вразброс",
};
