import {useCallback, useEffect, useState} from "react";
import {api, type Battle, type Control, type Participant} from "./api";
import Presets from "./Presets";
import {Confirm, messageOf, SettingsFields, useSubmit} from "./parts";
import {MODE, parseNumber, toSettings, toValues, type Values, without} from "./settings";

const REFRESH = 2000;
const UPGRADED = "SWORD_SKIN_BLADE";
const SKINS: Record<string, string> = {SWORD_SKIN_ROCK: "камень", SWORD_SKIN_SCISSORS: "ножницы", SWORD_SKIN_PAPER: "бумага", [UPGRADED]: "мечи"};
const MAX_SWORDS = 1000;
/** На ходу не меняется. */
const FIXED = ["swordsOnly", ...MODE, "bases.health", "bases.radius"];

/** Управление идущим боем (TASK-205). */
export default function BattleControl({battle, onChanged}: {battle: Battle; onChanged: () => Promise<void>}) {
    const {battleId} = battle;
    const [items, setItems] = useState<Participant[] | null>(null);
    // Команды с целой базой (TASK-274); боя за базы нет — пусто.
    const [teams, setTeams] = useState<number[]>([]);
    const [error, setError] = useState("");
    // Закреплённые — на сервере, для всех боёв (TASK-226).
    const [pins, setPins] = useState<string[]>([]);

    useEffect(() => { api.pins().then(setPins, e => setError(messageOf(e))); }, []);

    const togglePin = async (profileId: string) => {
        const pinned = !pins.includes(profileId);

        try {
            await api.setPin(profileId, pinned);
            setPins(now => [...now.filter(id => id !== profileId), ...(pinned ? [profileId] : [])]);
        } catch (e) {
            setError(messageOf(e));
        }
    };

    const load = useCallback(async () => {
        try {
            const now = await api.participants(battleId);

            setItems(now.items);
            setTeams(now.teams);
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

    // Сначала закреплённые, потом люди; порядок не скачет от обновления к обновлению.
    const sorted = items && [...items].sort((a, b) => Number(pins.includes(b.profileId)) - Number(pins.includes(a.profileId))
        || Number(a.bot ?? false) - Number(b.bot ?? false) || a.profileId.localeCompare(b.profileId));

    return <div className="control">
        <p className="muted">{battle.loop
            ? "Действия над участниками, кроме бана, — до конца этого боя. Параметры и число ботов останутся и в следующих боях по кругу."
            : "Всё, кроме бана, действует до конца этого боя."} Бессмертие и фиксацию мечей игрокам не показываем.</p>
        <h2>Участники</h2>
        {error && <p role="alert">{error}</p>}
        {!items && !error && <p>Загрузка…</p>}
        {sorted?.length === 0 && <p>В бою никого.</p>}
        <ul className="participants">{sorted?.map(item =>
            <ParticipantRow key={item.profileId} battleId={battleId} item={item} teams={teams} onChanged={load}
                pinned={pins.includes(item.profileId)} onPin={() => void togglePin(item.profileId)}/>)}</ul>
        {!battle.noBots && <Bots battle={battle} onChanged={async () => { await Promise.all([load(), onChanged()]); }}/>}
        <LiveSettings battle={battle} onChanged={onChanged}/>
    </div>;
}

type RowProps = {battleId: string; item: Participant; teams: number[]; pinned: boolean; onPin: () => void; onChanged: () => Promise<void>};

function ParticipantRow({battleId, item, teams, pinned, onPin, onChanged}: RowProps) {
    const {profileId, bot = false, active = false, immortal = false, swordsLocked = false, team = 0} = item;
    /** target — сколько мечей должно стать. */
    const [next, setNext] = useState<Control | {target: number} | null>(null);
    const name = item.nickname || profileId;
    const {busy, submit, status} = useSubmit(async () => {
        if ("target" in next!) {
            // Сервер прибавляет и убавляет: разница — от числа мечей в эту минуту.
            const now = (await api.participants(battleId)).items.find(p => p.profileId === profileId)?.swords ?? 0;
            const addSwords = Math.max(-MAX_SWORDS, next.target - now);

            if (addSwords) await api.control(battleId, profileId, {addSwords});
        } else {
            await api.control(battleId, profileId, next!);
        }

        await onChanged();
    });

    // Кнопки отправляют одно и то же действие с разными параметрами.
    useEffect(() => {
        if (next) void submit().finally(() => setNext(null));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [next]);

    return <li aria-label={name}>
        <div className="row">
            <button type="button" className="small" aria-pressed={pinned} onClick={onPin}>{pinned ? "Открепить" : "Закрепить"}</button>
            <strong>{name}</strong>
            <span className="muted">{bot ? "бот" : "игрок"}</span>
            {active
                ? <span>жизней {Math.ceil(item.lives ?? 0)}{item.skin && SKINS[item.skin] && `, вид: ${SKINS[item.skin]}`}</span>
                : <span className="muted">выбыл</span>}
        </div>
        <div className="row">
            {active && <>
                <label className="check"><input type="checkbox" checked={immortal} disabled={busy} onChange={() => setNext({immortal: !immortal})}/>Бессмертный</label>
                <label className="check"><input type="checkbox" checked={swordsLocked} disabled={busy} onChange={() => setNext({swordsLocked: !swordsLocked})}/>Число мечей зафиксировано</label>
                <Swords count={item.swords ?? 0} sent={next && "target" in next ? next.target : null} busy={busy}
                    onAdd={addSwords => setNext({addSwords})} onSet={target => setNext({target})}/>
                {team > 0 && teams.length > 1 && <label>Команда
                    <select value={next && "team" in next ? next.team : team} disabled={busy} title="Игрок сразу окажется у базы новой команды; мечи, жизни и счёт останутся"
                        onChange={e => setNext({team: Number(e.target.value)})}>
                        {[...new Set([...teams, team])].sort((a, b) => a - b).map(number => <option key={number} value={number}>{number}</option>)}
                    </select>
                </label>}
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

type SwordsProps = {count: number; sent: number | null; busy: boolean; onAdd: (count: number) => void; onSet: (count: number) => void};

/** Число мечей (TASK-226): обновляется само, пока поле не в фокусе; в фокусе — ввод нового числа. */
function Swords({count, sent, busy, onAdd, onSet}: SwordsProps) {
    const [draft, setDraft] = useState<string | null>(null);
    const target = /^\d{1,4}$/.test(draft?.trim() ?? "") ? Number(draft) : NaN;
    const valid = target <= MAX_SWORDS;

    return <form className="swords" onSubmit={e => {
        e.preventDefault();

        if (busy || !valid) return;

        onSet(target);
        // Уход из поля снова включает обновление.
        (document.activeElement as HTMLElement | null)?.blur();
    }}>
        <span>мечей</span>
        <button type="button" className="small" aria-label="Убрать меч" disabled={busy || !count} onClick={() => onAdd(-1)}>−</button>
        <input className="count" inputMode="numeric" aria-label="Мечей" title="Введите число и нажмите Enter" value={draft ?? String(sent ?? count)}
            aria-invalid={draft !== null && !valid} onFocus={e => { setDraft(String(count)); e.target.select(); }} onBlur={() => setDraft(null)}
            onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === "Escape") e.currentTarget.blur(); }}/>
        <button type="button" className="small" aria-label="Добавить меч" disabled={busy || count >= MAX_SWORDS} onClick={() => onAdd(1)}>+</button>
        {/* Нажатие не должно уводить фокус: с ним пропало бы введённое. */}
        {draft !== null && <button className="small" aria-label="Задать число мечей" disabled={busy || !valid} onMouseDown={e => e.preventDefault()}>✓</button>}
    </form>;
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
        await api.changeSettings(battle.battleId, toSettings(without(values, FIXED)));
        await onChanged();

        return "Параметры боя изменены";
    });

    return <form onSubmit={change.submit}>
        <h2>Параметры этого боя</h2>
        {battle.loop && <p>Бой идёт по кругу: изменения останутся и в следующих боях.</p>}
        <small>Жизни и мечи на входе — для тех, кто войдёт позже. Круг и поведение ботов — для тех, кого позовут позже; вход ботов по очереди — только с начала боя. Кто окажется за новой стеной арены, будет у неё, без урона. Песня у всех сменится через несколько секунд.</small>
        <Presets game={battle.game ?? "GAME_DODGEPOINT"} current={() => ({settings: toSettings(values)})}
            onApply={({settings}) => setValues({...toValues(settings), ...Object.fromEntries(FIXED.flatMap(name => values[name] === undefined ? [] : [[name, values[name]]]))})}/>
        <SettingsFields values={values} onChange={setValues} hidden={FIXED}/>
        <button className="primary" disabled={change.busy}>Изменить идущий бой</button>
        {change.status}
        <Confirm title="Сделать параметрами по умолчанию" question="Все новые бои этой игры начнутся с параметрами из этой формы. Прежние значения по умолчанию заменятся." action={async () => {
            const game = battle.game ?? "GAME_DODGEPOINT";

            // Число ботов и мест — не параметры боя: остаются прежними.
            await api.setDefaults(game, {...await api.defaults(game), settings: toSettings(without(values, MODE))});
        }}/>
    </form>;
}
