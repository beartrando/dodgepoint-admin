import {useEffect, useState} from "react";
import {api, type Defaults, type Game, type Preset} from "./api";
import {Confirm, messageOf, useSubmit} from "./parts";

/** Наборы параметров (TASK-227): выбранный заполняет форму, форма сохраняется под именем. */
export default function Presets({game, current, onApply}: {game: Game; current: () => Defaults; onApply: (data: Defaults) => void}) {
    const [items, setItems] = useState<Preset[]>([]);
    const [error, setError] = useState("");
    const [chosen, setChosen] = useState("");
    const [name, setName] = useState("");

    const load = async () => {
        try {
            setItems(await api.presets());
            setError("");
        } catch (e) {
            setError(messageOf(e));
        }
    };

    useEffect(() => { void load(); }, []);

    const own = items.filter(item => item.game === game);
    const preset = own.find(item => item.id === chosen);
    const title = name.trim();
    const replaces = own.some(item => item.name === title);
    const save = async () => {
        await api.savePreset(game, title, current());
        await load();
        setName("");
    };
    const {busy, submit, status} = useSubmit(async () => {
        await save();

        return "Набор сохранён";
    });

    // Не form: набор стоит внутри формы боя.
    return <fieldset className="presets">
        <legend>Наборы параметров</legend>
        <div className="field">
            <label>Набор
                <select value={preset ? chosen : ""} onChange={e => setChosen(e.target.value)}>
                    <option value="">{own.length ? "не выбран" : "сохранённых нет"}</option>
                    {own.map(({id, name}) => <option key={id} value={id}>{name}</option>)}
                </select>
            </label>
            {preset && <div className="row">
                <button type="button" onClick={() => onApply(preset.data)}>Заполнить форму</button>
                <Confirm title="Удалить набор" question={`Удалить набор «${preset.name}»?`} action={async () => { await api.deletePreset(preset.id); await load(); }}/>
            </div>}
        </div>
        <div className="field">
            <label>Сохранить форму как<input value={name} maxLength={60} placeholder="имя набора" onChange={e => setName(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }}/></label>
            {replaces
                ? <Confirm key={title} title="Заменить набор" question={`Набор «${title}» уже есть. Заменить?`} action={save}/>
                : <button type="button" disabled={busy || !title} onClick={() => void submit()}>Сохранить набор</button>}
            {status}
        </div>
        {error && <p role="alert">Наборы не загрузились: {error}</p>}
    </fieldset>;
}
