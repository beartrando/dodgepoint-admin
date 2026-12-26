import {useState} from "react";
import {changePassword} from "./api";
import {useSubmit} from "./parts";

/** Столько же требует сервер. */
const MIN_PASSWORD = 10;

/** Сменить свой пароль (TASK-223). */
export function Password() {
    const [current, setCurrent] = useState("");
    const [next, setNext] = useState("");
    const [repeat, setRepeat] = useState("");
    const {busy, submit, status} = useSubmit(async () => {
        if (next.length < MIN_PASSWORD) throw new Error(`Новый пароль короче ${MIN_PASSWORD} символов`);
        if (next !== repeat) throw new Error("Новый пароль и повтор не совпадают");

        await changePassword(current, next);
        setCurrent("");
        setNext("");
        setRepeat("");

        return "Пароль изменён, другие входы закрыты";
    });

    return <form className="password" onSubmit={submit}>
        <h1>Смена пароля</h1>
        <label>Текущий пароль<input type="password" value={current} onChange={e => setCurrent(e.target.value)} autoComplete="current-password" required/></label>
        <div className="field">
            <label>Новый пароль<input type="password" value={next} onChange={e => setNext(e.target.value)} autoComplete="new-password" required/></label>
            <small>Не короче {MIN_PASSWORD} символов</small>
        </div>
        <label>Новый пароль ещё раз<input type="password" value={repeat} onChange={e => setRepeat(e.target.value)} autoComplete="new-password" required/></label>
        <button className="primary" disabled={busy}>Сменить пароль</button>
        {status}
    </form>;
}
