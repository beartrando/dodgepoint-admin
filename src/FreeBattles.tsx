import {useCallback, useEffect, useState} from "react";
import {api, type Game, type Kept} from "./api";
import Presets from "./Presets";
import {Confirm, messageOf, SettingsFields, useSubmit} from "./parts";
import {ARENAS, MODE, parseNumber, toSettings, toValues, type Values, without} from "./settings";
import {useDefaults} from "./useDefaults";

const RANDOM = "";

/** Свободные бои игры (TASK-232): сервер следит, чтобы бой с местами был всегда, — с ботами и без. */
export function FreeBattles({game}: {game: Game}) {
    const [items, setItems] = useState<Kept[] | null>(null);
    const [error, setError] = useState("");

    const load = useCallback(async () => {
        try {
            setItems((await api.kept()).filter(({launch}) => (launch.game ?? "GAME_DODGEPOINT") === game));
            setError("");
        } catch (e) {
            setError(messageOf(e));
        }
    }, [game]);

    useEffect(() => { void load(); }, [load]);

    return <>
        <h1>Свободные бои</h1>
        <p>Пока включено, в игре всегда есть бой, куда можно войти. Набралось столько участников, что боты начинают уходить (а без ботов — заняты три четверти мест), или бой закончился — сразу начинается следующий. Лишние бои без людей закрываются сами.</p>
        {error && <p role="alert">{error}</p>}
        {!items && !error && <p>Загрузка…</p>}
        {items && [false, true].map(noBots =>
            <Kind key={String(noBots)} game={game} noBots={noBots} kept={items.find(({launch}) => (launch.noBots ?? false) === noBots)} onChanged={load}/>)}
    </>;
}

function Kind({game, noBots, kept, onChanged}: {game: Game; noBots: boolean; kept: Kept | undefined; onChanged: () => Promise<void>}) {
    const [open, setOpen] = useState(false);

    return <section className={kept ? "free on" : "free"}>
        <h2>{noBots ? "Без ботов" : "С ботами"} — {kept ? "включены" : "выключены"}</h2>
        {kept && <p>{noBots ? "" : `Ботов ${kept.launch.bots}, `}мест {kept.launch.size}. Идёт боёв: {kept.battleIds?.length ?? 0}.</p>}
        <div className="row">
            <button aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Свернуть" : kept ? "Изменить параметры" : "Настроить и включить"}</button>
            {kept && <Confirm title="Выключить" question="Выключить? Бои без людей остановятся, остальные доиграют." action={async () => {
                await api.unkeep(game, noBots);
                await onChanged();
            }}/>}
        </div>
        {open && <FreeForm game={game} noBots={noBots} launch={kept?.launch} onSaved={async () => {
            await onChanged();
            setOpen(false);
        }}/>}
    </section>;
}

function FreeForm({game, noBots, launch, onSaved}: {game: Game; noBots: boolean; launch: Kept["launch"] | undefined; onSaved: () => Promise<void>}) {
    const {defaults, error} = useDefaults(game);
    const [arena, setArena] = useState(!launch || launch.randomArena ? RANDOM : String(launch.settings?.arena ?? "ARENA_OPEN"));
    // null — не меняли: значение по умолчанию.
    const [ownBots, setBots] = useState<string | null>(launch?.bots ? String(launch.bots) : null);
    const [ownSize, setSize] = useState<string | null>(launch?.size ? String(launch.size) : null);
    const [leave, setLeave] = useState(!launch || !launch.departureThreshold || launch.departureThreshold <= (launch.size ?? 0));
    const [values, setValues] = useState<Values>(() => toValues(launch?.settings ?? {}));
    const bots = ownBots ?? String(defaults?.bots || 10);
    const size = ownSize ?? String(defaults?.size ?? 20);
    const seats = () => parseNumber("Мест в бою", size, 2, 200, true);
    const count = () => parseNumber("Ботов", bots, 1, 100, true);
    const settings = () => ({...toSettings(values), ...(arena === RANDOM ? {} : {arena})});
    const {busy, submit, status} = useSubmit(async () => {
        const total = seats();

        if (!noBots && count() >= total) throw new Error("Ботов должно быть меньше, чем мест: место нужно и игроку");

        await api.keep({
            game, noBots, size: total, randomArena: arena === RANDOM, settings: settings(),
            // Порог больше числа мест — боты не уходят.
            ...(noBots ? {} : {bots: count(), ...(leave ? {} : {departureThreshold: total + 1})}),
        });
        await onSaved();
    });

    return <form onSubmit={submit}>
        <Presets game={game} current={() => ({settings: settings(), ...(noBots ? {} : {bots: count()}), size: seats()})} onApply={data => {
            setValues(without(toValues(data.settings), MODE));
            setArena(String(data.settings.arena ?? RANDOM));
            setBots(data.bots === undefined ? null : String(data.bots));
            setSize(data.size === undefined ? null : String(data.size));
        }}/>
        <fieldset>
            <legend>Бой</legend>
            <label>Арена
                <select value={arena} onChange={e => setArena(e.target.value)}>
                    <option value={RANDOM}>случайная в каждом бою</option>
                    {Object.entries(ARENAS).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
                </select>
            </label>
            {!noBots && <label>Ботов<input inputMode="numeric" value={bots} onChange={e => setBots(e.target.value)}/></label>}
            <label>Мест в бою<input inputMode="numeric" value={size} onChange={e => setSize(e.target.value)}/></label>
            {!noBots && <label className="check"><input type="checkbox" checked={leave} onChange={e => setLeave(e.target.checked)}/>Боты уходят, освобождая место игрокам</label>}
        </fieldset>
        {error && <p role="alert">Значения по умолчанию не загрузились: {error}</p>}
        <SettingsFields values={values} onChange={setValues} fallback={toValues(defaults?.settings ?? {})} hidden={MODE}/>
        {launch && <p>Бои без людей сразу сменятся на новые, остальные доиграют со старыми параметрами.</p>}
        <button className="primary" disabled={busy}>{launch ? "Сохранить" : "Включить"}</button>
        {status}
    </form>;
}
