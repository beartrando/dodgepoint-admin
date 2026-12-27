import {type FormEvent, useState} from "react";
import {ALBUMS, GROUPS, show, tracksOf, type Values} from "./settings";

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
    const chosen = new Set(tracksOf(value));
    const toggle = (names: string[], on: boolean) => {
        names.forEach(name => on ? chosen.add(name) : chosen.delete(name));
        onChange([...chosen].join(","));
    };

    return <div className="tracks">
        {ALBUMS.map(({name: album, title, tracks}) => {
            const names = Object.keys(tracks).map(track => `${album}/${track}`);
            const count = names.filter(name => chosen.has(name)).length;

            return <div key={album} role="group" aria-label={`Альбом «${title}»`}>
                <label className="check"><input type="checkbox" checked={count === names.length} onChange={e => toggle(names, e.target.checked)}
                    ref={input => { if (input) input.indeterminate = count > 0 && count < names.length; }}/><b>Весь альбом «{title}»</b></label>
                {Object.entries(tracks).map(([track, song]) => <label className="check" key={track}>
                    <input type="checkbox" checked={chosen.has(`${album}/${track}`)} onChange={e => toggle([`${album}/${track}`], e.target.checked)}/>{song}
                </label>)}
            </div>;
        })}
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
