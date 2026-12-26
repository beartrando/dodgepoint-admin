import {useCallback, useEffect, useState} from "react";
import {api, type Ban} from "./api";
import {Confirm, messageOf} from "./parts";

export function Bans() {
    const [items, setItems] = useState<Ban[] | null>(null);
    const [error, setError] = useState("");

    const load = useCallback(async () => {
        try {
            setItems(await api.bans());
            setError("");
        } catch (e) {
            setError(messageOf(e));
        }
    }, []);

    useEffect(() => { void load(); }, [load]);

    return <>
        <h1>Забаненные игроки</h1>
        {error && <p role="alert">{error}</p>}
        {!items && !error && <p>Загрузка…</p>}
        {items?.length === 0 && <p>Забаненных нет.</p>}
        <ul className="battles">{items?.map(({profileId, nickname, bannedAt}) => <li key={profileId} className="row">
            <strong>{nickname || profileId}</strong>
            {bannedAt && <span className="muted">с {new Date(bannedAt).toLocaleString("ru")}</span>}
            <Confirm title="Разбанить" question={`Разбанить ${nickname || profileId}?`} action={async () => {
                await api.unban(profileId);
                await load();
            }}/>
        </li>)}</ul>
    </>;
}
