import {useCallback, useEffect, useState} from "react";
import {api, type Battle, type Defaults as DefaultValues, type Game, isSignedIn, type Kept, onSignedOut, signIn, signOut} from "./api";
import BattleControl from "./BattleControl";
import Presets from "./Presets";
import {Audience} from "./Audience";
import {Bans} from "./Bans";
import {FreeBattles} from "./FreeBattles";
import {Password} from "./Password";
import {useDefaults} from "./useDefaults";
import {Confirm, messageOf, SettingsFields, useSubmit} from "./parts";
import {ARENAS, FIELDS, MODE, parseNumber, show, toSettings, toValues, type Values, without} from "./settings";

declare const __APP_VERSION__: string;

const GAMES: Record<Game, string> = {GAME_SPIN_SWORD: "Spin Sword Arena", GAME_DODGEPOINT: "Dodgepoint", GAME_SHADOW_COMMANDOS: "Shadow Commandos Zone"};
const GAME_KEY = "game";
const REFRESH = 3000;
const TABS = {battles: "Бои", free: "Свободные бои", create: "Новый бой", defaults: "По умолчанию", audience: "Игроки", bans: "Баны", password: "Пароль"};

export default function App() {
    const [signedIn, setSignedIn] = useState(isSignedIn);
    const [tab, setTab] = useState<keyof typeof TABS>("battles");
    // Панель одна на все игры бэкенда: разделы показывают выбранную, выбор запоминается.
    const [game, setGame] = useState<Game>(() => {
        const saved = localStorage.getItem(GAME_KEY);

        return saved && saved in GAMES ? saved as Game : "GAME_SPIN_SWORD";
    });

    useEffect(() => onSignedOut(() => setSignedIn(false)), []);

    if (!signedIn) return <SignIn onDone={() => setSignedIn(true)}/>;

    return <>
        <header>
            <select aria-label="Игра" value={game} onChange={e => {
                localStorage.setItem(GAME_KEY, e.target.value);
                setGame(e.target.value as Game);
            }}>
                {Object.entries(GAMES).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
            </select>
            <nav>{Object.entries(TABS).map(([name, title]) =>
                <button key={name} aria-current={tab === name ? "page" : undefined} onClick={() => setTab(name as keyof typeof TABS)}>{title}</button>)}
            </nav>
            <span className="muted">{__APP_VERSION__}</span>
            <button onClick={signOut}>Выйти</button>
        </header>
        <main>
            {tab === "battles" && <Battles key={game} game={game}/>}
            {tab === "free" && <FreeBattles key={game} game={game}/>}
            {tab === "create" && <Create key={game} game={game} onCreated={() => setTab("battles")}/>}
            {tab === "defaults" && <Defaults key={game} game={game}/>}
            {tab === "audience" && <Audience key={game} game={game}/>}
            {tab === "bans" && <Bans/>}
            {tab === "password" && <Password/>}
        </main>
    </>;
}

function SignIn({onDone}: {onDone: () => void}) {
    const [login, setLogin] = useState("");
    const [password, setPassword] = useState("");
    const {busy, submit, status} = useSubmit(async () => {
        await signIn(login, password);
        onDone();
    });

    return <main className="sign-in">
        <form onSubmit={submit}>
            <h1>Управление боями</h1>
            <label>Логин<input value={login} onChange={e => setLogin(e.target.value)} autoComplete="username" autoFocus required/></label>
            <label>Пароль<input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required/></label>
            <button className="primary" disabled={busy}>Войти</button>
            {status}
        </form>
    </main>;
}

function elapsed(createdAt: string | undefined, now: number): string {
    if (!createdAt) return "";

    const seconds = Math.max(0, Math.floor((now - Date.parse(createdAt)) / 1000));
    const two = (value: number) => String(value).padStart(2, "0");

    return `${Math.floor(seconds / 3600)}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
}

const kindOf = (battle: Battle): string => [
    battle.training ? "тренировка" : battle.private ? "приватный" : "публичный",
    battle.launched && "запущен из панели или скриптом",
    battle.noBots && "без ботов",
    battle.loop && "по кругу",
].filter(Boolean).join(", ");

function Battles({game}: {game: Game}) {
    const [items, setItems] = useState<Battle[] | null>(null);
    const [kept, setKept] = useState<Kept[]>([]);
    const [error, setError] = useState("");
    const [now, setNow] = useState(Date.now);

    const load = useCallback(async () => {
        try {
            const [battles, free] = await Promise.all([api.battles(), api.kept()]);
            // Нулевое значение перечисления (Dodgepoint) в JSON не приходит.
            setItems(battles.filter(battle => (battle.game ?? "GAME_DODGEPOINT") === game));
            setKept(free);
            setNow(Date.now());
            setError("");
        } catch (e) {
            setError(messageOf(e));
        }
    }, [game]);

    useEffect(() => {
        void load();
        const timer = setInterval(() => void load(), REFRESH);

        return () => clearInterval(timer);
    }, [load]);

    return <>
        <h1>Идущие бои{items && ` — ${items.length}`}</h1>
        {error && <p role="alert">{error}</p>}
        {!items && !error && <p>Загрузка…</p>}
        {items?.length === 0 && <p>Сейчас никто не играет.</p>}
        <ul className="battles">{items?.map(battle => <BattleCard key={battle.battleId} battle={battle} kept={kept.some(({battleIds = []}) => battleIds.includes(battle.battleId))} now={now} onStopped={load}/>)}</ul>
    </>;
}

function BattleCard({battle, kept, now, onStopped}: {battle: Battle; kept: boolean; now: number; onStopped: () => Promise<void>}) {
    const settings = battle.settings ?? {};
    const values = toValues(settings);
    const [open, setOpen] = useState(false);

    return <li>
        <div className="row">
            <strong>{GAMES[battle.game ?? "GAME_DODGEPOINT"]}</strong>
            <span>{kindOf(battle)}{kept && ", свободный"}</span>
            <span>игроков {battle.players ?? 0}, ботов {battle.bots ?? 0}, мест {battle.size ?? 0}</span>
            <span className="muted">идёт {elapsed(battle.createdAt, now)}</span>
        </div>
        <dl>
            <div><dt>Арена</dt><dd>{ARENAS[String(settings.arena ?? "ARENA_OPEN")]}</dd></div>
            {FIELDS.filter(({name}) => values[name] !== undefined).map(({name, label}) =>
                <div key={name}><dt>{label}</dt><dd>{show(values[name]!)}</dd></div>)}
        </dl>
        <p className="muted">Остальные параметры — как на сервере. {battle.battleId}</p>
        <button aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Свернуть управление" : "Управлять"}</button>
        {open && <BattleControl battle={battle} onChanged={onStopped}/>}
        <Confirm title="Остановить" action={async () => {
            await api.stop(battle.battleId);
            await onStopped();
        }} question={`Остановить бой?${battle.players ? ` В нём игроков: ${battle.players}.` : ""}${kept ? " Если других свободных нет, сразу начнётся следующий." : ""}`}/>
    </li>;
}

function Create({game, onCreated}: {game: Game; onCreated: () => void}) {
    const [arena, setArena] = useState("ARENA_OPEN");
    // null — не меняли: значение по умолчанию.
    const [ownBots, setBots] = useState<string | null>(null);
    const [ownSize, setSize] = useState<string | null>(null);
    const [isPrivate, setPrivate] = useState(false);
    const [loop, setLoop] = useState(false);
    const [leave, setLeave] = useState(false);
    const [values, setValues] = useState<Values>({});
    const {defaults, error: defaultsError} = useDefaults(game);
    const bots = ownBots ?? String(defaults?.bots || 10);
    const size = ownSize ?? String(defaults?.size ?? 20);
    const {busy, submit, status} = useSubmit(async () => {
        const seats = parseNumber("Мест в бою", size, 2, 200, true);
        const count = parseNumber("Ботов", bots, 1, 100, true);

        if (count > seats) throw new Error("Ботов больше, чем мест в бою");

        await api.create({
            game, private: isPrivate, loop, bots: count, size: seats,
            // Порог больше числа мест — боты не уходят; из приватного они не уходят и так.
            ...(isPrivate || leave ? {} : {departureThreshold: seats + 1}),
            settings: {...toSettings(values), arena},
        });
        onCreated();
    });

    return <form onSubmit={submit}>
        <h1>Новый бой</h1>
        <Presets game={game} current={() => ({
            settings: {...toSettings(values), arena}, bots: parseNumber("Ботов", bots, 1, 100, true), size: parseNumber("Мест в бою", size, 2, 200, true),
        })} onApply={({settings, bots, size}) => {
            setValues(toValues(settings));
            setArena(String(settings.arena ?? "ARENA_OPEN"));
            setBots(bots === undefined ? null : String(bots));
            setSize(size === undefined ? null : String(size));
        }}/>
        <fieldset>
            <legend>Бой</legend>
            <label>Арена
                <select value={arena} onChange={e => setArena(e.target.value)}>
                    {Object.entries(ARENAS).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
                </select>
            </label>
            <label>Ботов<input inputMode="numeric" value={bots} onChange={e => setBots(e.target.value)}/></label>
            <label>Мест в бою<input inputMode="numeric" value={size} onChange={e => setSize(e.target.value)}/></label>
            <label className="check"><input type="checkbox" checked={isPrivate} onChange={e => setPrivate(e.target.checked)}/>Приватный</label>
            <label className="check"><input type="checkbox" checked={loop} onChange={e => setLoop(e.target.checked)}/>По кругу: закончился — запустить такой же</label>
            {!isPrivate && <label className="check"><input type="checkbox" checked={leave} onChange={e => setLeave(e.target.checked)}/>Боты уходят, освобождая место игрокам</label>}
        </fieldset>
        {defaultsError && <p role="alert">Значения по умолчанию не загрузились: {defaultsError}</p>}
        <SettingsFields values={values} onChange={setValues} fallback={toValues(defaults?.settings ?? {})}/>
        <button className="primary" disabled={busy}>Создать бой</button>
        {status}
    </form>;
}

function Defaults({game}: {game: Game}) {
    const {defaults, error} = useDefaults(game);

    return <>
        <h1>Параметры по умолчанию</h1>
        <p>Действуют на новые бои, в том числе на тренировку. Идущие бои не меняются. Значение, заданное самому бою, важнее.</p>
        {error && <p role="alert">{error}</p>}
        {!defaults && !error && <p>Загрузка…</p>}
        {defaults && <DefaultsForm game={game} initial={defaults}/>}
    </>;
}

function DefaultsForm({game, initial}: {game: Game; initial: DefaultValues}) {
    const [values, setValues] = useState<Values>(() => toValues(initial.settings));
    const [bots, setBots] = useState(String(initial.bots ?? ""));
    const [size, setSize] = useState(String(initial.size ?? ""));
    const current = (): DefaultValues => ({
        settings: toSettings(values),
        ...(bots.trim() ? {bots: parseNumber("Ботов", bots, 0, 100, true)} : {}),
        ...(size.trim() ? {size: parseNumber("Мест в бою", size, 2, 200, true)} : {}),
    });
    const {busy, submit, status} = useSubmit(async () => {
        await api.setDefaults(game, current());

        return "Сохранено";
    });

    return <form onSubmit={submit}>
        <Presets game={game} current={current} onApply={data => {
            setValues(without(toValues(data.settings), MODE));
            setBots(String(data.bots ?? ""));
            setSize(String(data.size ?? ""));
        }}/>
        <fieldset>
            <legend>Боты и места</legend>
            <div className="field"><label>Ботов<input inputMode="numeric" value={bots} placeholder="как на сервере" onChange={e => setBots(e.target.value)}/></label>
                <small>Меньше, чем мест: место нужно и игроку. На тренировку не действует</small></div>
            <label>Мест в бою<input inputMode="numeric" value={size} placeholder="как на сервере" onChange={e => setSize(e.target.value)}/></label>
        </fieldset>
        <SettingsFields values={values} onChange={setValues} hidden={MODE} reset/>
        <button className="primary" disabled={busy}>Сохранить</button>
        {status}
    </form>;
}
