# Ссылки на аниме

В anime-ids.json ключом служит ID трека. Значения по порядку — MAL, AniList, позиция в рейтинге популярности и Шикимори. Ноль означает отсутствие данных. Ссылка Шикимори требует отдельного подтверждения по каталогу или странице. В anime-names.json хранятся те же значения, годы и варианты названия. Справочник загружается при добавлении трека.

Для новых записей animeRefs хранится в документе трека. Поле quizDifficulty (1–5) задаёт начальную сложность до накопления ответов. При автоматическом выборе поле отсутствует.

Источники названий и идентификаторов

- [Shikimori](https://shikimori.io/) и [Fribb/anime-lists](https://github.com/Fribb/anime-lists)
- [Anime Offline Database, manami-project](https://github.com/manami-project/anime-offline-database/tree/2026-27), выпуск 2026-27. Производные справочники anime-names.json и anime-ids.json доступны по [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), содержимое по [DbCL 1.0](https://opendatacommons.org/licenses/dbcl/1-0/).

При отсутствии локального совпадения форма запрашивает названия у AniList, Jikan и Шикимори. При сбое внешних сервисов можно сохранить запись без ссылок.
