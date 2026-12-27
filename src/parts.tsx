import {type FormEvent, useState} from "react";
import {useAlbums} from "./albums";
import {GROUPS, show, tracksOf, type Values} from "./settings";

export const messageOf = (error: unknown) => error instanceof Error ? error.message : String(error);

/** Отправка формы: пока идёт — кнопка закрыта, ошибка — под формой. */
export function useSubmit(action: () => Promise<string | void>) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [done, setDone] = useState("");

    const submit = async (event?: FormEvent) => {
        event?.preventDefault();
        setBusy(true);
        setError("");
        setDone("");

        try {
            setDone(await action() || "");
        } catch (e) {
            setError(messageOf(e));
        } finally {
            setBusy(false);
        }
    };

    return {busy, submit, status: <>
        {error && <p role="alert">{error}</p>}
        {done && <p role="status">{done}</p>}
    </>};
}

/** Кнопка с подтверждением. */
export function Confirm({title, question, action}: {title: string; question: string; action: () => Promise<void>}) {
    const [asking, setAsking] = useState(false);
    const {busy, submit, status} = useSubmit(async () => {
        await action();
        setAsking(false);
    });

    return <>
        {asking
            ? <div className="row">
                <span>{question}</span>
                <button type="button" className="danger" disabled={busy} onClick={() => void submit()}>Да, {title.toLowerCase()}</button>
                <button type="button" disabled={busy} onClick={() => setAsking(false)}>Нет</button>
            </div>
            : <button type="button" onClick={() => setAsking(true)}>{title}</button>}
        {status}
    </>;
}

/** Галочки песен по альбомам (TASK-254); ни одной — [fallback], а нет и его — «Викинги». */
function Tracks({value, fallback, hint, onChange}: {value: string; fallback?: string; hint?: string; onChange: (value: string) => void}) {
    const albums = useAlbums();
    const chosen = new Set(tracksOf(value));
    const known = new Set(albums?.flatMap(({tracks}) => tracks.map(({id}) => id)));
    const lost = albums ? [...chosen].filter(id => !known.has(id)) : [];
    const toggle = (ids: string[], on: boolean) => {
        ids.forEach(id => on ? chosen.add(id) : chosen.delete(id));
        onChange([...chosen].join(","));
    };
    const box = (id: string, title: string) => <label className="check" key={id}>
        <input type="checkbox" checked={chosen.has(id)} onChange={e => toggle([id], e.target.checked)}/>{title}
    </label>;

    return <div className="tracks">
        {albums === undefined && <span>Загрузка списка песен…</span>}
        {albums === null && <p role="alert">Список песен не загрузился. Отмеченное раньше сохранится.</p>}
        {albums?.map(({name, title, tracks}) => {
            const ids = tracks.map(({id}) => id);
            const count = ids.filter(id => chosen.has(id)).length;

            return <div key={name} role="group" aria-label={`Альбом «${title}»`}>
                <label className="check"><input type="checkbox" checked={count === ids.length} onChange={e => toggle(ids, e.target.checked)}
                    ref={input => { if (input) input.indeterminate = count > 0 && count < ids.length; }}/><b>Весь альбом «{title}»</b></label>
                {tracks.map(track => box(track.id, track.title))}
            </div>;
        })}
        {lost.length > 0 && <div role="group" aria-label="Нет в списке"><b>Нет в списке (старые версии)</b>{lost.map(id => box(id, id))}</div>}
        <small>{hint}. {chosen.size ? `Отмечено: ${chosen.size}`
            : fallback ? `Ничего не отмечено — по умолчанию, песен: ${tracksOf(fallback).length}` : "Ничего не отмечено — весь альбом «Викинги»"}</small>
    </div>;
}

/** Поля параметров; пустое поле — [fallback], а нет и его — настройка сервера. */
export function SettingsFields({values, onChange, fallback = {}, reset = false, hidden = []}: {
    values: Values; onChange: (values: Values) => void; fallback?: Values; reset?: boolean; hidden?: string[];
}) {
    const group = ({title, fields}: typeof GROUPS[number]) => <fieldset key={title}>
        <legend>{title}</legend>
        {fields.filter(({name}) => !hidden.includes(name)).map(field => {
            const value = values[field.name] ?? "";
            const empty = fallback[field.name] === undefined ? "как на сервере" : `по умолчанию: ${show(fallback[field.name]!)}`;
            const set = (next: string) => onChange({...values, [field.name]: next});

            if (field.type === "tracks") return <Tracks key={field.name} value={value} fallback={fallback[field.name]} hint={field.hint} onChange={set}/>;

            return <div className="field" key={field.name}>
                <label>{field.label}
                    {field.type === "boolean"
                        ? <select value={value} onChange={e => set(e.target.value)}>
                            <option value="">{empty}</option>
                            <option value="true">да</option>
                            <option value="false">нет</option>
                        </select>
                        : <input inputMode="decimal" value={value} placeholder={empty} onChange={e => set(e.target.value)}/>}
                </label>
                {reset && value !== "" && <button type="button" onClick={() => set("")} aria-label={`Вернуть как было: ${field.label}`}>Вернуть как было</button>}
                {field.hint && <small>{field.hint}</small>}
            </div>;
        })}
    </fieldset>;

    return <>
        {GROUPS.filter(({extra}) => !extra).map(group)}
        <details>
            <summary>Остальные параметры</summary>
            <div className="extra">{GROUPS.filter(({extra}) => extra).map(group)}</div>
        </details>
    </>;
}
