import {useCallback, useEffect, useState} from "react";
import {api, type Audience as Data, type AudienceDay, type Game} from "./api";
import {messageOf} from "./parts";

const COLUMNS = {fought: "Дошли до боя", day1: "На следующий день", day7: "На 7-й день", returned: "Вернулись когда-либо"};
type Column = keyof typeof COLUMNS;

const over = (day: AudienceDay, column: Column) => column === "day1" ? day.day1Over : column === "day7" ? day.day7Over : true;
const share = (part: number, whole: number) => whole ? `${part} (${Math.round(100 * part / whole)}%)` : "—";

/** Аналитика (TASK-268): доходят ли новые игроки до боя и возвращаются ли. */
export function Audience({game}: {game: Game}) {
    const [data, setData] = useState<Data | null>(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState("");

    const load = useCallback(async () => {
        try {
            setData(await api.audience(game));
            setError("");
        } catch (e) {
            setError(messageOf(e));
        }
    }, [game]);

    useEffect(() => { void load(); }, [load]);

    const mark = async (profileId: string, own: boolean) => {
        setBusy(profileId);
        try {
            await api.markProfile(profileId, own);
            await load();
        } catch (e) {
            setError(messageOf(e));
        } finally {
            setBusy("");
        }
    };

    // Доля — только по дням, для которых срок уже прошёл.
    const total = (column: Column) => {
        const days = data!.days.filter(day => over(day, column));

        return share(days.reduce((sum, day) => sum + day[column], 0), days.reduce((sum, day) => sum + day.newcomers, 0));
    };

    return <>
        <h1>Игроки</h1>
        {error && <p role="alert">{error}</p>}
        {!data && !error && <p>Загрузка…</p>}
        {data && <>
            <p className="muted">По дню первого запуска, время UTC. Свои профили и роботы Google Play не считаются.</p>
            {data.days.length === 0 ? <p>Новых игроков пока нет.</p> : <div className="scroll"><table>
                <thead><tr><th>День</th><th>Новых</th>{Object.values(COLUMNS).map(title => <th key={title}>{title}</th>)}</tr></thead>
                <tbody>
                    <tr><th>Всего</th><td>{data.days.reduce((sum, day) => sum + day.newcomers, 0)}</td>
                        {(Object.keys(COLUMNS) as Column[]).map(column => <td key={column}>{total(column)}</td>)}</tr>
                    {data.days.map(day => <tr key={day.day}><th>{day.day}</th><td>{day.newcomers}</td>
                        {(Object.keys(COLUMNS) as Column[]).map(column => <td key={column}>{over(day, column) ? share(day[column], day.newcomers) : "ещё рано"}</td>)}</tr>)}
                </tbody>
            </table></div>}
            <h2>Профили</h2>
            <ul className="battles">{data.profiles.map(({profileId, nickname, firstDay, lastDay, days, battles, mark: marked}) => {
                const own = marked === "PROFILE_MARK_OWN";
                const robot = marked === "PROFILE_MARK_ROBOT";
                const name = nickname || profileId;

                return <li key={profileId} className="row">
                    <strong>{name}</strong>
                    {(own || robot) && <span>{own ? "свой" : "робот Google Play"}</span>}
                    <span className="muted">дней: {days}, боёв: {battles}, {firstDay === lastDay ? firstDay : `${firstDay} — ${lastDay}`}</span>
                    <button disabled={busy === profileId} aria-label={`${own || robot ? "Снять пометку" : "Это свой"}: ${name}`} onClick={() => void mark(profileId, !own && !robot)}>
                        {own || robot ? "Снять пометку" : "Это свой"}</button>
                </li>;
            })}</ul>
        </>}
    </>;
}
