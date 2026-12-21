# Alin ang i-run?

Isang tanong lang: **bago ba o luma ang project?**

| Project | I-run | Bakit |
|---|---|---|
| **Bago** (walang tables) | `RUN_ALL.sql` | Lahat ng 32 migration, 0001→0032, isang paste |
| **Luma** (may `profiles` na) | `PREFLIGHT.sql`, tapos `RUN_PENDING.sql` | 0001–0018 naka-apply na; 0019–0032 ang kulang |

**Huwag mag-isa-isang file.** Hindi mo kailangang pumili kung alin sa 32 ang tama — iyon ang trabaho ng bundle.

## Bago ang kahit ano

`PREFLIGHT.sql` ay **read-only**. Walang binabago. Sinasabi nito:

- nasaang migration ka na
- ilang row ang mawawala
- may totoong bayad ba sa lumang `orders`
- may `is_admin` ba ang `profiles` mo

Patakbuhin ito kahit sa bagong project — walang masisira.

## Bakit may luma pang files

Ang `migrations/` ay **kasaysayan**, hindi listahan ng dapat i-run.

```
0001–0018   nagtatag ng profiles, chat_messages, push_subscriptions,
            search_usage, is_admin, handle_new_user, at ng
            payment-proofs bucket na GINAGAMIT PA RIN ng GCash ngayon
0019–0023   welcome credit, profile grants, web search limit, scan bucket
0024–0032   Student AI: ledger, payments, GCash, images, finance
```

Kaya **hindi lahat ng luma ay patay**. Ang `0011` ang gumawa ng bucket para sa resibo ng GCash. Kapag tinanggal mo ang file na iyon, babagsak ang `/buy`.

## Bakit isang beses lang ang RUN_ALL

Hindi ito re-runnable, at normal iyon. Halimbawa: binabasa ng `0008` ang `profiles.skin_type`, pero tinanggal iyon ng `0024`. Kapag inulit mo ang buong bundle sa project na tapos na, babagsak ito sa `0008` — tama lang, dahil tapos na ang install.

Kapag **nabitin** ang isang run sa gitna, tingnan ang error, ayusin, tapos i-run muli mula sa file na iyon pababa — o i-reset ang project at magsimula sa `RUN_ALL.sql`.

## Kapag may bagong migration (hal. 0033)

Isulat ang file, tapos:

```bash
npm run sql:all       # muling buuin ang RUN_ALL.sql
npm run sql:pending   # muling buuin ang RUN_PENDING.sql
```

Pero **hindi** RUN_ALL ang i-run mo sa existing project. Ito ang pagkakaiba:

| Saan | Ano ang i-run |
|---|---|
| **Existing** project, may bagong 0033 | Ang **0033 lang** (o ang bagong `RUN_PENDING.sql`) |
| **Bagong** project, kahit kailan | `RUN_ALL.sql` — kasama na ang 0033 |

Ang `RUN_ALL.sql` ay **build artifact**, hindi listahan na mina-manage mo.
Binubuo ito mula sa `migrations/`, kaya awtomatikong kasama ang anumang
bagong file.

Kapag nakalimutan mong idagdag ang bagong migration sa `SECTIONS` ng
`scripts/build-pending-sql.mjs`, **mag-e-error ang `npm run sql:pending`** at
pangalanan ang file. Hindi ito makakalusot nang tahimik.

Ang test na `tests/run-all-sql.test.ts` ay nagpapatakbo ng buong `RUN_ALL.sql` sa isang blangkong database at sinusuri ang dulo: wala nang skincare tables, nandiyan ang lahat ng RPC. Kapag may nakalimutan kang idagdag sa bundle, babagsak ito.
