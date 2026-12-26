import {useCallback, useEffect, useState} from "react";
import {api, type Battle, type Defaults as DefaultValues, type Game, isSignedIn, type Kept, onSignedOut, signIn, signOut} from "./api";
import BattleControl from "./BattleControl";
import Presets from "./Presets";
import {Bans} from "./Bans";
import {Password} from "./Password";
import {Confirm, messageOf, SettingsFields, useSubmit} from "./parts";
import {ARENAS, FIELDS, MODE, parseNumber, show, toSettings, toValues, type Values, without} from "./settings";

declare const __APP_VERSION__: string;

const GAMES: Record<Game, string> = {GAME_SPIN_SWORD: "Spin Sword Arena", GAME_DODGEPOINT: "Dodgepoint"};
const REFRESH = 3000;
const TABS = {battles: "Бои", create: "Новый бой", defaults: "По умолчанию", bans: "Баны", password: "Пароль"};

export default function App() {
    const [signedIn, setSignedIn] = useState(isSignedIn);
    const [tab, setTab] = useState<keyof typeof TABS>("battles");

    useEffect(() => onSignedOut(() => setSignedIn(false)), []);

    if (!signedIn) return <SignIn onDone={() => setSignedIn(true)}/>;

    return <>
        <header>
            <nav>{Object.entries(TABS).map(([name, title]) =>
                <button key={name} aria-current={tab === name ? "page" : undefined} onClick={() => setTab(name as keyof typeof TABS)}>{title}</button>)}
            </nav>
            <span className="muted">{__APP_VERSION__}</span>
            <button onClick={signOut}>Выйти</button>
        </header>
        <main>
            {tab === "battles" && <Battles/>}
            {tab === "create" && <Create onCreated={() => setTab("battles")}/>}
            {tab === "defaults" && <Defaults/>}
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

function Battles() {
    const [items, setItems] = useState<Battle[] | null>(null);
    const [kept, setKept] = useState<Kept[]>([]);
    const [error, setError] = useState("");
    const [now, setNow] = useState(Date.now);

    const load = useCallback(async () => {
        try {
            const [battles, permanent] = await Promise.all([api.battles(), api.kept()]);
            setItems(battles);
            setKept(permanent);
            setNow(Date.now());
            setError("");
        } catch (e) {
            setError(messageOf(e));
        }
    }, []);

    useEffect(() => {
        void load();
        const timer = setInterval(() => void load(), REFRESH);

        return () => clearInterval(timer);
    }, [load]);

    return <>
        <h1>Идущие бои{items && ` — ${items.length}`}</h1>
        {error && <p role="alert">{error}</p>}
        {!items && !error && <p>Загрузка…</p>}
        {kept.map(item => <KeptCard key={item.launch.game ?? "GAME_DODGEPOINT"} kept={item} onStopped={load}/>)}
        {items?.length === 0 && <p>Сейчас никто не играет.</p>}
        <ul className="battles">{items?.map(battle => <BattleCard key={battle.battleId} battle={battle} kept={kept.some(item => item.battleId === battle.battleId)} now={now} onStopped={load}/>)}</ul>
    </>;
}

function KeptCard({kept: {launch}, onStopped}: {kept: Kept; onStopped: () => Promise<void>}) {
    const game = launch.game ?? "GAME_DODGEPOINT";

    return <section className="kept">
        <p>Постоянный бой включён: <strong>{GAMES[game]}</strong>, ботов {launch.bots || "как на сервере"}, мест {launch.size || "как на сервере"}. Закончится — сразу начнётся следующий.</p>
        <Confirm title="Выключить" question="Выключить постоянный бой? Идущий тоже остановится." action={async () => {
            await api.unkeep(game);
            await onStopped();
        }}/>
    </section>;
}

function BattleCard({battle, kept, now, onStopped}: {battle: Battle; kept: boolean; now: number; onStopped: () => Promise<void>}) {
    const settings = battle.settings ?? {};
    const values = toValues(settings);
    const [open, setOpen] = useState(false);

    return <li>
        <div className="row">
            <strong>{GAMES[battle.game ?? "GAME_DODGEPOINT"]}</strong>
            <span>{kindOf(battle)}{kept && ", постоянный"}</span>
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
        }} question={`Остановить бой?${battle.players ? ` В нём игроков: ${battle.players}.` : ""}${kept ? " Сразу начнётся следующий." : ""}`}/>
    </li>;
}

function GameSelect({game, onChange}: {game: Game; onChange: (game: Game) => void}) {
    return <label>Игра
        <select value={game} onChange={e => onChange(e.target.value as Game)}>
            {Object.entries(GAMES).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
        </select>
    </label>;
}

/** Значения по умолчанию выбранной игры; ответ для прежней игры не учитывается. */
function useDefaults(game: Game) {
    const [loaded, setLoaded] = useState<{game: Game; defaults: DefaultValues} | null>(null);
    const [error, setError] = useState("");

    useEffect(() => {
        let current = true;

        setError("");
        api.defaults(game)
            .then(defaults => { if (current) setLoaded({game, defaults}); })
            .catch(e => { if (current) setError(messageOf(e)); });

        return () => { current = false; };
    }, [game]);

    return {defaults: loaded?.game === game ? loaded.defaults : null, error};
}

function Create({onCreated}: {onCreated: () => void}) {
    const [game, setGame] = useState<Game>("GAME_SPIN_SWORD");
    const [arena, setArena] = useState("ARENA_OPEN");
    // null — не меняли: значение по умолчанию.
    const [ownBots, setBots] = useState<string | null>(null);
    const [ownSize, setSize] = useState<string | null>(null);
    const [isPrivate, setPrivate] = useState(false);
    const [loop, setLoop] = useState(false);
    const [permanent, setPermanent] = useState(false);
    const [leave, setLeave] = useState(false);
    const [values, setValues] = useState<Values>({});
    const {defaults, error: defaultsError} = useDefaults(game);
    const bots = ownBots ?? String(defaults?.bots || 10);
    const size = ownSize ?? String(defaults?.size ?? 20);
    const {busy, submit, status} = useSubmit(async () => {
        const seats = parseNumber("Мест в бою", size, 2, 200, true);
        const count = parseNumber("Ботов", bots, 1, 100, true);

        if (count > seats) throw new Error("Ботов больше, чем мест в бою");

        const closed = isPrivate && !permanent;

        await (permanent ? api.keep : api.create)({
            game, private: closed, loop: loop && !permanent, bots: count, size: seats,
            // Порог больше числа мест — боты не уходят; из приватного они не уходят и так.
            ...(closed || leave ? {} : {departureThreshold: seats + 1}),
            settings: {...toSettings(values), arena},
        });
        onCreated();
    });

    return <form onSubmit={submit}>
        <h1>Новый бой</h1>
        <Presets key={game} game={game} current={() => ({
            settings: {...toSettings(values), arena}, bots: parseNumber("Ботов", bots, 1, 100, true), size: parseNumber("Мест в бою", size, 2, 200, true),
        })} onApply={({settings, bots, size}) => {
            setValues(toValues(settings));
            setArena(String(settings.arena ?? "ARENA_OPEN"));
            setBots(bots === undefined ? null : String(bots));
            setSize(size === undefined ? null : String(size));
        }}/>
        <fieldset>
            <legend>Бой</legend>
            <GameSelect game={game} onChange={setGame}/>
            <label>Арена
                <select value={arena} onChange={e => setArena(e.target.value)}>
                    {Object.entries(ARENAS).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
                </select>
            </label>
            <label>Ботов<input inputMode="numeric" value={bots} onChange={e => setBots(e.target.value)}/></label>
            <label>Мест в бою<input inputMode="numeric" value={size} onChange={e => setSize(e.target.value)}/></label>
            <label className="check"><input type="checkbox" checked={permanent} onChange={e => setPermanent(e.target.checked)}/>Постоянный: у игры всегда идёт один такой бой</label>
            {!permanent && <label className="check"><input type="checkbox" checked={isPrivate} onChange={e => setPrivate(e.target.checked)}/>Приватный</label>}
            {!permanent && <label className="check"><input type="checkbox" checked={loop} onChange={e => setLoop(e.target.checked)}/>По кругу: закончился — запустить такой же</label>}
            {(permanent || !isPrivate) && <label className="check"><input type="checkbox" checked={leave} onChange={e => setLeave(e.target.checked)}/>Боты уходят, освобождая место игрокам</label>}
        </fieldset>
        {defaultsError && <p role="alert">Значения по умолчанию не загрузились: {defaultsError}</p>}
        <SettingsFields values={values} onChange={setValues} fallback={toValues(defaults?.settings ?? {})}/>
        {permanent && <p>Если постоянный бой этой игры уже включён, параметры подействуют со следующего боя.</p>}
        <button className="primary" disabled={busy}>{permanent ? "Включить постоянный бой" : "Создать бой"}</button>
        {status}
    </form>;
}

function Defaults() {
    const [game, setGame] = useState<Game>("GAME_SPIN_SWORD");
    const {defaults, error} = useDefaults(game);

    return <>
        <h1>Параметры по умолчанию</h1>
        <p>Действуют на новые бои, в том числе на тренировку. Идущие бои не меняются. Значение, заданное самому бою, важнее.</p>
        <GameSelect game={game} onChange={setGame}/>
        {error && <p role="alert">{error}</p>}
        {!defaults && !error && <p>Загрузка…</p>}
        {defaults && <DefaultsForm key={game} game={game} initial={defaults}/>}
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
