import {useEffect, useState} from "react";
import {api, type Defaults as DefaultValues, type Game} from "./api";
import {messageOf} from "./parts";

/** Значения по умолчанию выбранной игры; ответ для прежней игры не учитывается. */
export function useDefaults(game: Game) {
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
