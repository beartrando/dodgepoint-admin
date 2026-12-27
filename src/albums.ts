import {useEffect, useState} from "react";

/** Песни боя по альбомам (TASK-254): список в хранилище, загружает его tools/make/music/upload.py корневого репозитория. */
export type Album = {name: string; title: string; tracks: Array<{id: string; title: string}>};

const URL = "https://media.beartrando.org/uat/music/albums.json";

/** undefined — загружается, null — не загрузился. */
export function useAlbums(): Album[] | null | undefined {
    const [albums, setAlbums] = useState<Album[] | null>();

    useEffect(() => {
        let open = true;

        fetch(URL)
            .then(response => response.ok ? response.json() : Promise.reject(new Error(String(response.status))))
            .then((list: {albums: Album[]}) => { if (open) setAlbums(list.albums); })
            .catch(() => { if (open) setAlbums(null); });

        return () => { open = false; };
    }, []);

    return albums;
}
