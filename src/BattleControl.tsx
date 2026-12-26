import {useCallback, useEffect, useState} from "react";
import {api, type Battle, type Control, type Participant} from "./api";
import {Confirm, messageOf, SettingsFields, useSubmit} from "./parts";
import {parseNumber, toSettings, toValues, type Values} from "./settings";

const REFRESH = 2000;
const UPGRADED = "SWORD_SKIN_BLADE";
const SKINS: Record<string, string> = {SWORD_SKIN_ROCK: "камень", SWORD_SKIN_SCISSORS: "ножницы", SWORD_SKIN_PAPER: "бумага", [UPGRADED]: "мечи"};
/** На ходу не меняется. */
const FIXED = ["swordsOnly"];

/** Управление идущим боем (TASK-205). */
export default function BattleControl({battle, onChanged}: {battle: Battle; onChanged: () => Promise<void>}) {
    const {battleId} = battle;
    const [items, setItems] = useState<Participant[] | null>(null);
    const [error, setError] = useState("");

    const load = useCallback(async () => {
        try {
            setItems(await api.participants(battleId));
            setError("");
        } catch (e) {
            setError(messageOf(e));
        }
    }, [battleId]);

    useEffect(() => {
        void load();
        const timer = setInterval(() => void load(), REFRESH);

        return () => clearInterval(timer);
    }, [load]);

    // Сначала люди; порядок не скачет от обновления к обновлению.
    const sorted = items && [...items].sort((a, b) => Number(a.bot ?? false) - Number(b.bot ?? false) || a.profileId.localeCompare(b.profileId));

    return <div className="control">
        <p className="muted">Всё, кроме бана, действует до конца этого боя. Бессмертие и фиксацию мечей игрокам не показываем.</p>
        <h2>Участники</h2>
        {error && <p role="alert">{error}</p>}
        {!items && !error && <p>Загрузка…</p>}
        {sorted?.length === 0 && <p>В бою никого.</p>}
        <ul className="participants">{sorted?.map(item =>
            <ParticipantRow key={item.profileId} battleId={battleId} item={item} onChanged={load}/>)}</ul>
        {!battle.noBots && <Bots battle={battle} onChanged={async () => { await Promise.all([load(), onChanged()]); }}/>}
        <LiveSettings battle={battle} onChanged={onChanged}/>
    </div>;
}

function ParticipantRow({battleId, item, onChanged}: {battleId: string; item: Participant; onChanged: () => Promise<void>}) {
    const {profileId, bot = false, active = false, immortal = false, swordsLocked = false} = item;
    const [amount, setAmount] = useState("10");
    const [next, setNext] = useState<Control | null>(null);
    const name = item.nickname || profileId;
    const {busy, submit, status} = useSubmit(async () => {
        await api.control(battleId, profileId, next!);
        await onChanged();
    });

    // Кнопки отправляют одно и то же действие с разными параметрами.
    useEffect(() => {
        if (next) void submit().finally(() => setNext(null));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [next]);

    const swords = (sign: 1 | -1) => {
        const count = Math.floor(Number(amount));

        if (count >= 1 && count <= 1000) setNext({addSwords: sign * count});
    };

    return <li aria-label={name}>
        <div className="row">
            <strong>{name}</strong>
            <span className="muted">{bot ? "бот" : "игрок"}</span>
            {active
                ? <span>жизней {Math.ceil(item.lives ?? 0)}, мечей {item.swords ?? 0}{item.skin && SKINS[item.skin] && `, вид: ${SKINS[item.skin]}`}</span>
                : <span className="muted">выбыл</span>}
        </div>
        <div className="row">
            {active && <>
                <label className="check"><input type="checkbox" checked={immortal} disabled={busy} onChange={() => setNext({immortal: !immortal})}/>Бессмертный</label>
                <label className="check"><input type="checkbox" checked={swordsLocked} disabled={busy} onChange={() => setNext({swordsLocked: !swordsLocked})}/>Число мечей зафиксировано</label>
                <span className="row">
                    <input className="amount" inputMode="numeric" aria-label="Сколько мечей" value={amount} onChange={e => setAmount(e.target.value)}/>
                    <button disabled={busy} onClick={() => swords(1)}>Добавить мечи</button>
                    <button disabled={busy} onClick={() => swords(-1)}>Убрать мечи</button>
                </span>
                {item.skin === UPGRADED && <button disabled={busy} onClick={() => setNext({removeUpgrade: true})}>Снять апгрейд</button>}
            </>}
            {bot
                ? active && <Confirm title="Убрать бота" question={`Убрать ${name}? Другого вместо него не позовут.`} action={async () => { await api.kick(battleId, profileId); await onChanged(); }}/>
                : <>
                    {active && <Confirm title="Выгнать" question={`Выгнать ${name}? В этот бой игрок не вернётся.`} action={async () => { await api.kick(battleId, profileId); await onChanged(); }}/>}
                    <Confirm title="Забанить" question={`Забанить ${name}? Игрок не войдёт ни в один бой, пока бан не снят.`} action={async () => { await api.ban(profileId); await onChanged(); }}/>
                </>}
        </div>
        {active && swordsLocked && <small>Пока мечи зафиксированы, победа этому участнику не засчитывается.</small>}
        {status}
    </li>;
}

function Bots({battle, onChanged}: {battle: Battle; onChanged: () => Promise<void>}) {
    const [count, setCount] = useState(String(battle.bots ?? 0));
    const {busy, submit, status} = useSubmit(async () => {
        await api.setBots(battle.battleId, parseNumber("Ботов", count, 0, 100, true));
        await onChanged();

        return "Принято: боты заходят и уходят за несколько секунд";
    });

    return <form onSubmit={submit}>
        <h2>Боты</h2>
        <div className="row">
            <label>Держать в бою ботов<input className="amount" inputMode="numeric" value={count} onChange={e => setCount(e.target.value)}/></label>
            <button disabled={busy}>Применить</button>
        </div>
        {status}
    </form>;
}

function LiveSettings({battle, onChanged}: {battle: Battle; onChanged: () => Promise<void>}) {
    const [values, setValues] = useState<Values>(() => toValues(battle.settings ?? {}));
    const change = useSubmit(async () => {
        // Неизменяемое — не отправляется: сервер сохранит прежнее.
        await api.changeSettings(battle.battleId, toSettings(Object.fromEntries(Object.entries(values).filter(([name]) => !FIXED.includes(name)))));
        await onChanged();

        return "Параметры боя изменены";
    });

    return <form onSubmit={change.submit}>
        <h2>Параметры этого боя</h2>
        <small>Жизни и мечи на входе — для тех, кто войдёт позже. Круг и поведение ботов — для тех, кого позовут позже. Кто окажется за новой стеной арены, будет у неё, без урона.</small>
        <SettingsFields values={values} onChange={setValues} hidden={FIXED}/>
        <button className="primary" disabled={change.busy}>Изменить идущий бой</button>
        {change.status}
        <Confirm title="Сделать параметрами по умолчанию" question="Все новые бои этой игры начнутся с параметрами из этой формы. Прежние значения по умолчанию заменятся." action={async () => {
            const game = battle.game ?? "GAME_DODGEPOINT";

            // Число ботов и мест — не параметры боя: остаются прежними.
            await api.setDefaults(game, {...await api.defaults(game), settings: toSettings(values)});
        }}/>
    </form>;
}
