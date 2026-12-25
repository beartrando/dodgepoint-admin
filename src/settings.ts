/** Параметры боя — BattleSettings из контракта battle.proto; чего нет — настройка сервера. */
export type Settings = {
    bonusWeights?: BonusWeight[];
    [name: string]: number | boolean | string | BonusWeight[] | undefined;
};

type BonusWeight = {kind: string; weight?: number};

type Field = {name: string; label: string; hint?: string} & (
    | {type: "number"; min: number; max: number; integer?: boolean}
    | {type: "boolean"}
);

/** Пределы проверяет и сервер: matchmaking, battle-settings.ts. */
export const GROUPS: Array<{title: string; fields: Field[]}> = [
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
            ["BONUS_BLAST", "Взрыв"], ["BONUS_FIRE_RATE", "Скорострельность"], ["BONUS_MULTISHOT", "Мультивыстрел"],
            ["BONUS_WEAPON_BOOST", "Усиление оружия"],
        ] as const).map(([name, label]) => ({name, label, type: "number", min: 0, max: 1000})),
    },
];

export const FIELDS = GROUPS.flatMap(group => group.fields);

/** Значения формы; пустая строка — не задано. */
export type Values = Record<string, string>;

const isBonus = (name: string) => name.startsWith("BONUS_");

export function toValues(settings: Settings): Values {
    const values: Values = {};

    for (const {name} of FIELDS) {
        const bonus = settings.bonusWeights?.find(item => item.kind === name);
        // Нулевой вес в JSON не приходит.
        const value = bonus ? bonus.weight ?? 0 : settings[name];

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

export function toSettings(values: Values): Settings {
    const settings: Settings = {};
    const bonusWeights: BonusWeight[] = [];

    for (const field of FIELDS) {
        const text = values[field.name] ?? "";

        if (!text.trim()) continue;

        if (field.type === "boolean") {
            settings[field.name] = text === "true";
        } else {
            const value = parseNumber(field.label, text, field.min, field.max, field.integer);

            if (isBonus(field.name)) bonusWeights.push({kind: field.name, weight: value});
            else settings[field.name] = value;
        }
    }

    return bonusWeights.length ? {...settings, bonusWeights} : settings;
}

export const show = (value: string): string => value === "true" ? "да" : value === "false" ? "нет" : value;

export const ARENAS: Record<string, string> = {
    ARENA_OPEN: "без колонн",
    ARENA_COLUMN: "колонна в центре",
    ARENA_COLUMNS: "колонны вразброс",
};
