import {type FormEvent, useState} from "react";
import {GROUPS, show, type Values} from "./settings";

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
