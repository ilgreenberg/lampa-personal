/* Время чудес · Lampa 1.1.0 · standalone ES5 */
(function (window) {
    'use strict';

    var L = window.Lampa;
    var KEY = 'holiday_cinema_ru';
    var TITLE = 'Новый год и Рождество';
    var BATCH = 24;
    var themes = [
        {name: 'Рождественские истории', keywords: '207317|33965', genres: '35|10749|10751|16|14', query: 'Рождество'},
        {name: 'В канун Нового года', keywords: '613', genres: '35|10749|10751|16|14', query: 'Новый год'},
        {name: 'Сказки для всей семьи', keywords: '207317|33965', genres: '16|10751', query: 'Санта'},
        {name: 'Вечер для двоих', keywords: '207317|33965|613', genres: '10749', query: 'Рождественская любовь'},
        {name: 'Новинки 2025–2026', keywords: '207317|33965|613', genres: '35|10749|10751|16|14', query: 'Рождество', recent: true},
        {name: 'Советский и российский Новый год', keywords: '207317|33965|613', query: 'Новый год', domestic: true}
    ];

    function words(s) {
        return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-z0-9а-я]+/g, ' ').trim();
    }

    // Доверяем метке D только в контексте звука. Год и название обязательны.
    function evidence(movie, item) {
        var raw = String(item && item.Title || '');
        var year = String(movie.release_date || '').slice(0, 4);
        var found = /(?:^|\D)((?:19|20)\d\d)(?!\d)/.exec(raw);
        if (!found || found[1] !== year) return '';
        var before = raw.slice(0, found.index);
        var names = [words(movie.title), words(movie.original_title)];
        var match = [before].concat(before.split(/[\/|]/)).some(function (part) {
            var name = words(part.replace(/^\s*(?:\[[^\]]*\]\s*)+/, ''));
            return name && names.indexOf(name) !== -1;
        });
        if (!match || /(?:сезон|сери[ияй]|антологи|дилоги|трилоги|коллекци|\bs\d{1,2}e?\d*\b)/i.test(raw)) return '';

        var tail = raw.slice(found.index + found[0].length).toLowerCase().replace(/ё/g, 'е');
        // Не учитывать Dolby Digital, 3D, D-Theater или букву в названии релиз-группы.
        tail = tail.replace(/(?:\b[23][ -]?d\b|\bd[ -]?(?:theater|vision|ts)\b|dolby[ .-]*d\b)/g, ' ');
        var audio = ' ' + words(tail) + ' ';
        if (/ (?:без|нет|не|no) (?:русского |полного |rus )?(?:дубл|dub|d )| (?:дубляж|dub) (?:отсутствует|нет) /.test(audio)) return '';
        var dub = '(?:[2-9xх]*dub(?:bed)?|[2-9xх]*d|дб|дубляж|дублированный|дублировано|дублирование|дубл)';
        var rus = '(?:[2-9xх]*rus|ru|russian|рус|русский|российский|русская)';
        var explicit = new RegExp(' (' + rus + ' (?:полный |лицензионный )?' + dub + '|' + dub + ' ' + rus + ') ');
        if (/ (?:sub|subs|субтитры|суб) (?:rus|ru|рус) (?:dub|d) | (?:dub|d) (?:rus|ru|рус) (?:sub|subs|субтитры|суб) /.test(audio)) return '';
        if (/ (?:ukr|ua|укр|kaz|kz|eng|english) (?:dub|d) (?:rus|ru|рус) (?:mvo|dvo|avo) /.test(audio)) return '';
        if (explicit.test(audio)) return 'Дубляж RU';
        if (/ (?:sub|subs|субтитры|суб) (?:rus|ru|рус) | (?:rus|ru|рус) (?:sub|subs|субтитры|суб) /.test(audio)) return '';
        if (/ (?:ukr|ua|укр|украинск[а-я]*|kaz|kz|казахск[а-я]*|bel|deu|ger|fre|fra|ita|spa|pol|hin|english dub|eng dub|rus mvo|rus dvo|rus avo) /.test(audio)) return '';
        if (!new RegExp(' ' + dub + ' ').test(audio)) return '';
        var tracker = String(item.Tracker || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        var local = /^(?:rutracker|rutor|kinozal|nnmclub|nnm|megapeer|riperam|rustorka|lostfilm|selezen)/.test(tracker);
        if (local && /[а-яё]/i.test(before)) return 'Вероятный дубляж RU';
        return '';
    }

    function inspect(movie, results) {
        var best = null;
        results.some(function (item) {
            var label = evidence(movie, item);
            if (!label) return false;
            best = {label: label, tracker: String(item.Tracker || '').slice(0, 30)};
            return label === 'Дубляж RU';
        });
        return best;
    }

    function request(run, done, ms) {
        var finished = false;
        var timer = setTimeout(function () { finish(null); }, ms);
        function finish(data) {
            if (finished) return;
            finished = true;
            clearTimeout(timer);
            done(data);
        }
        try { run(finish, function () { finish(null); }); }
        catch (error) {
            if (finished) throw error;
            finish(null);
        }
    }

    // Сначала тематические теги TMDB. Если TMDB недоступен, ищем по названию через CUB.
    function discover(theme, page, done) {
        var sources = L.Api.sources;
        function list(source, params, next) {
            request(function (ok, fail) {
                sources[source].list(params, ok, fail);
            }, function (data) {
                if (!data || !Array.isArray(data.results)) return next(null);
                var today = new Date().toISOString().slice(0, 10);
                var items = data.results.filter(function (m) {
                    return m && m.id && m.title && !m.adult && !m.original_name &&
                        m.release_date && m.release_date <= today &&
                        (theme.domestic ? m.original_language === 'ru' &&
                            (!m.origin_country || !m.origin_country.length || m.origin_country.some(function (c) { return c === 'RU' || c === 'SU'; })) :
                            m.original_language !== 'ru') &&
                        (!theme.recent || (m.release_date >= '2025-01-01' && m.release_date <= '2026-12-31')) &&
                        !(m.genre_ids || []).some(function (id) { return id === 27 || id === 99; });
                }).map(function (m) {
                    return {movie: m, source: source, proof: null, domestic: !!theme.domestic};
                });
                next({items: items, more: page < (data.total_pages || 1), source: source});
            }, 12000);
        }

        var filter = {'vote_count.gte': theme.domestic || theme.recent ? 1 : 25, 'without_genres': '27,99', include_adult: false};
        if (theme.recent) {
            filter['primary_release_date.gte'] = '2025-01-01';
            filter['primary_release_date.lte'] = '2026-12-31';
        }
        if (theme.domestic) {
            filter.with_original_language = 'ru';
        }
        list('tmdb', {
            url: 'discover/movie', page: page, langs: 'ru-RU', genres: theme.genres,
            keywords: theme.keywords, sort_by: 'popularity.desc',
            filter: filter
        }, function (result) {
            if (result && (result.items.length || !theme.domestic || page > 1)) return done(result);
            list('cub', {url: 'search/movie', page: page, query: encodeURIComponent(theme.query)}, done);
        });
    }

    function check(entry, done) {
        var m = entry.movie;
        request(function (ok, fail) {
            L.Parser.get({
                search: m.title,
                movie: {
                    id: m.id, title: m.title, original_title: m.original_title || m.title,
                    release_date: m.release_date, original_language: m.original_language,
                    genres: m.genres || (m.genre_ids || []).map(function (id) { return {id: id}; })
                }
            }, ok, fail);
        }, function (data) {
            if (!data || !Array.isArray(data.Results)) return done(false);
            entry.proof = inspect(m, data.Results);
            done(true);
        }, (Number(L.Storage.field('parse_timeout')) || 15) * 1000 + 1500);
    }

    function parserEnabled() {
        if (!L.Parser || typeof L.Parser.get !== 'function' ||
            (window.lampa_settings && window.lampa_settings.torrents_use === false)) return false;
        var setting = L.Storage.field('parser_use');
        return setting !== false && setting !== 'false' && setting !== 0 && setting !== '0';
    }

    // Кэшируем только итог проверки, без ссылок на раздачи и настроек подключения.
    function Checks() {
        var key = KEY + '_checks_v1', items = {}, dirty = false;
        try { items = JSON.parse(window.localStorage.getItem(key)) || {}; } catch (e) {}
        if (typeof items !== 'object' || Array.isArray(items)) items = {};
        function id(entry) {
            return 'm' + entry.movie.id + '_' + entry.movie.release_date.slice(0, 4);
        }
        this.read = function (entry) {
            var hit = items[id(entry)];
            if (!hit || !(hit.until > Date.now())) return false;
            entry.proof = hit.proof || null;
            return true;
        };
        this.put = function (entry) {
            items[id(entry)] = {proof: entry.proof, until: Date.now() + (entry.proof ? 24 : 6) * 3600000};
            dirty = true;
        };
        this.flush = function () {
            if (!dirty) return;
            var keys = Object.keys(items).filter(function (k) { return items[k] && items[k].until > Date.now(); });
            keys.sort(function (a, b) { return items[b].until - items[a].until; });
            var keep = {};
            keys.slice(0, 400).forEach(function (k) { keep[k] = items[k]; });
            items = keep;
            try { window.localStorage.setItem(key, JSON.stringify(items)); } catch (e) {}
            dirty = false;
        };
        this.clear = function () { items = {}; dirty = true; this.flush(); };
    }

    function daily(entries, date) {
        var day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
        return entries.length ? entries[day % entries.length] : null;
    }

    // Две очереди делят лимит в два одновременных запроса. Продолжение ряда
    // приоритетнее фоновой проверки. Пауза не отменяет общие запросы Lampa.
    function Catalogue(update) {
        var self = this, cache = new Checks();
        var generation = 0, active = false, timer, ahead;
        var seen, queues, pages, pending, running, failures, wanted, prefetch, batch;

        this.reset = function (clear) {
            generation++;
            clearTimeout(timer);
            clearTimeout(ahead);
            if (clear) cache.clear();
            self.entries = [];
            self.enabled = parserEnabled();
            self.checked = self.errors = self.failedLists = self.foreign = 0;
            self.fallback = self.halted = false;
            seen = {};
            queues = themes.map(function () { return []; });
            pages = themes.map(function () { return 1; });
            pending = [];
            running = failures = 0;
            wanted = null;
            prefetch = true;
            self.loading = false;
            self.more(-1, true);
        };

        function schedule() {
            clearTimeout(timer);
            if (active) timer = setTimeout(pump, 280);
        }

        function pump() {
            if (!active) return;
            if (self.loading) return loadPages();
            if (wanted !== null && pending.length <= BATCH) {
                if (running) return;
                var row = wanted;
                wanted = null;
                return self.more(row);
            }
            if (self.enabled && !self.halted) {
                while (running < 2 && pending.length && !self.halted && active) {
                    running++;
                    verify(pending.shift(), generation);
                }
            }
            if (!running && !pending.length) {
                cache.flush();
                if (prefetch && !self.halted && self.hasMore()) {
                    clearTimeout(ahead);
                    ahead = setTimeout(function () {
                        if (active && prefetch && !self.busy()) self.more();
                    }, 1600);
                }
            }
        }

        function verify(entry, stamp) {
            check(entry, function (ok) {
                if (stamp !== generation) return;
                running--;
                self.checked++;
                if (ok) {
                    failures = 0;
                    cache.put(entry);
                    if (self.checked % 6 === 0 || !pending.length || !active) cache.flush();
                } else {
                    self.errors++;
                    entry.error = true;
                    if (++failures >= 3) {
                        self.halted = true;
                        pending = [];
                        cache.flush();
                    }
                }
                if (active) update(entry);
                schedule();
            });
        }

        function fill() {
            var remaining = batch.row < 0 ? BATCH : 8;
            var fresh = [], available = true;
            while (remaining && available) {
                available = false;
                batch.rows.forEach(function (i) {
                    var queue = queues[i];
                    while (queue.length && remaining) {
                        var entry = queue.shift();
                        var id = 'm' + entry.movie.id;
                        if (seen[id]) continue;
                        seen[id] = true;
                        entry.row = i;
                        self.entries.push(entry);
                        if (!entry.domestic) {
                            self.foreign++;
                            if (self.enabled && !self.halted) {
                                if (cache.read(entry)) self.checked++;
                                else fresh.push(entry);
                            }
                        }
                        remaining--;
                        available = true;
                        break;
                    }
                });
            }
            pending = fresh.concat(pending);
            self.loading = false;
            if (active) update();
            schedule();
        }

        function loadPages() {
            if (!batch.fetch.length && !batch.running) return fill();
            while (active && batch.fetch.length && batch.running < 2) {
                batch.running++;
                fetchPage(batch.fetch.shift(), generation);
            }
        }

        function fetchPage(i, stamp) {
            discover(themes[i], pages[i], function (result) {
                if (stamp !== generation) return;
                if (result) {
                    queues[i] = queues[i].concat(result.items);
                    pages[i] = result.more ? pages[i] + 1 : 0;
                    if (result.source === 'cub') self.fallback = true;
                } else {
                    self.failedLists++;
                    pages[i] = 0;
                }
                batch.running--;
                if (active) loadPages();
            });
        }

        this.more = function (row, initial) {
            if (self.loading) return;
            if (typeof row !== 'number') row = -1;
            clearTimeout(ahead);
            if (!initial) prefetch = false;
            if (running || pending.length > BATCH) {
                wanted = row;
                return;
            }
            // Выделяем новинки до общего ряда, чтобы не терять их из-за дублей.
            var rows = row >= 0 ? [row] : [4, 0, 1, 2, 3, 5];
            batch = {row: row, rows: rows, running: 0, fetch: rows.filter(function (i) {
                while (queues[i].length && seen['m' + queues[i][0].movie.id]) queues[i].shift();
                return pages[i] && queues[i].length < (row >= 0 ? 8 : BATCH / themes.length);
            })};
            self.loading = true;
            if (active) update();
            loadPages();
        };
        this.hasMore = function (row) {
            return pages.some(function (page, i) {
                return (row === undefined || row === i) && (page || queues[i].some(function (e) {
                    return !seen['m' + e.movie.id];
                }));
            });
        };
        this.nearEnd = function (row) {
            if (!active || !self.hasMore(row) || wanted === row || (self.loading && batch.row === row)) return;
            if (self.loading) wanted = row;
            else self.more(row);
        };
        this.busy = function () {
            return !!(self.loading || running || pending.length || wanted !== null);
        };
        this.resume = function () {
            active = true;
            if (self.loading) loadPages();
            if (!self.loading) pump();
        };
        this.pause = function () {
            active = false;
            clearTimeout(timer);
            clearTimeout(ahead);
            cache.flush();
        };
        this.destroy = function () { self.pause(); generation++; };
    }

    var icon = '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M16 2v28M4 9l24 14M4 23L28 9M12 5l4 4 4-4M12 27l4-4 4 4M5 14l5-2-1-5M23 25l-1-5 5-2M5 18l5 2-1 5M23 7l-1 5 5 2"/></svg>';

    // Векторный пейзаж остаётся на экране и без загрузки кадров из каталога.
    function night() {
        var scene = '<svg class="hc-night" viewBox="0 0 800 340" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">' +
            '<circle cx="533" cy="93" r="59" fill="#ffe7b5"/><circle cx="533" cy="93" r="68" fill="none" stroke="#ffe7b5" opacity=".28"/>' +
            '<path fill="#416877" d="M0 240L191 126 267 178 382 90 490 169 549 135 630 179 760 72 800 90V340H0Z"/>' +
            '<path fill="#94b8bc" d="M320 137L382 90 442 134 393 119 379 135 366 120ZM670 146L760 72 800 90V114L748 98 732 123 720 113Z"/>' +
            '<path fill="#244858" d="M0 220Q200 310 462 180T800 181V340H0Z"/>';
        function fir(x, y, s, color) {
            return '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')"><path fill="' + color + '" d="M0 0L-16 40H-10L-25 65H-15L-35 96H35L15 65H25L10 40H16Z"/><path fill="#cfdfd9" d="M0 0L-14 34 -4 27 2 30 11 27ZM-9 41L-22 60 -4 52 -2 44ZM-14 66L-32 91 -17 83 -3 64Z"/></g>';
        }
        var i;
        for (i = 0; i < 26; i++) scene += fir(171 + i * 26, 143 + i * 13 % 45, .7 + i % 3 * .14, '#173749');
        scene += '<path fill="#aac4c6" d="M0 307Q290 171 580 230Q650 236 800 188V340H0Z"/>' +
            '<g transform="translate(450 142)"><path fill="#9e4833" d="M0 50L47 8H124L161 56V102H0Z"/><path fill="#502833" d="M94 55H161V102H94ZM109 0H122V32H109Z"/>' +
            '<path fill="#183444" d="M44 9H126L174 58H90Z"/><path d="M-10 58L45 6H125L174 58M45 6L91 58H174" stroke-width="9" stroke-linecap="round" stroke="#f1efe1" fill="none"/>' +
            '<path fill="#ffcd71" d="M18 57H34V80H18ZM58 57H74V80H58ZM110 66H123V84H110ZM136 66H149V84H136Z"/><circle cx="46" cy="36" r="7" fill="#ffdd8c"/></g>' +
            '<path fill="#dae7df" d="M0 296Q490 215 588 240T800 222V340H0Z"/>' +
            fir(384, 85, 2, '#143744') + fir(661, 71, 2.2, '#103442') + fir(763, 4, 3.4, '#0a2430') +
            '<path fill="#446878" d="M0 328Q330 215 648 277T800 275V340H0Z"/>';
        for (i = 1; i < 126; i++) {
            scene += '<circle cx="' + (i * 137 % 800) + '" cy="' + (i * i * 73 % 337) + '" r="' + (i % 3 + .6) + '" fill="#fff6da" opacity=".72"/>';
        }
        return scene + '</svg>';
    }

    var css = [
        '.hc{background:#081922;color:#fbf8ef;position:relative;overflow:hidden;font-size:1.25vw;line-height:1.25;display:flex;flex-direction:column}',
        '.hc *{box-sizing:border-box}.hc-hero{position:relative;flex:none;height:42%;overflow:hidden;background:radial-gradient(ellipse at 78% 35%,#507983,#153c4e 42%,#0c222e 80%)}',
        '.hc-night,.hc-pic{position:absolute;right:0;top:0;width:63%;height:100%;object-fit:cover;object-position:50% 35%}',
        '.hc-shade{position:absolute;inset:0;top:0;bottom:0;left:0;right:0;background:linear-gradient(0deg,#081922,transparent 29%),linear-gradient(90deg,#0b2230 0%,#0b2230 37%,rgba(11,34,48,.82) 47%,transparent 72%)}',
        '.hc-copy{position:absolute;left:4%;width:53%;top:48%;transform:translateY(-50%)}',
        '.hc-brand,.hc-meta{color:#f7ce86;display:flex;align-items:center}.hc-brand{font-weight:700;text-transform:uppercase;letter-spacing:.22em;font-size:.84em}.hc-brand svg{width:1.65em;height:1.65em;margin-right:.72em}',
        '.hc-title,.hc-desc{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}',
        '.hc-title{font: bold 2.85em/1.04 Georgia,serif;letter-spacing:-.025em;margin:.23em 0;color:#fff6e1;max-height:2.08em}',
        '.hc-title.long{font-size:2.1em}.hc-meta{font-weight:600;font-size:.96em;white-space:nowrap;overflow:hidden}',
        '.hc-desc{line-height:1.36;max-height:2.72em;width:92%;margin-top:.62em;color:#e1ebed}',
        '.hc-bar{display:flex;align-items:center;flex:none;padding:.55em 4% .8em;white-space:nowrap;overflow-x:auto}',
        '.hc-btn{background:#19323d;border-radius:2em;padding:.65em 1.1em;font-size:.96em;margin-right:.6em;cursor:pointer;font-weight:600}',
        '.hc-btn.on{background:#ae3540}.hc .hc-btn.focus{color:#091b22;background:#ffe6b1;box-shadow:0 0 0 .13em #081922,0 0 0 .23em #ffe6b1}',
        '.hc-status{margin-left:auto;color:#b1c8cc;font-size:.92em;padding-left:1em}',
        '.hc-list{flex:1;min-height:0;overflow:auto;position:relative;padding-bottom:30vh}',
        '.hc-row{position:relative;padding-top:.24em;margin-bottom:1.05em}.hc-label{margin:0 4%;font-size:1.36em;font-weight:600;letter-spacing:-.015em}',
        '.hc-strip{display:flex;position:relative;overflow:auto;padding:.85em 4% .35em}.hc-strip::-webkit-scrollbar,.hc-list::-webkit-scrollbar,.hc-bar::-webkit-scrollbar{display:none}',
        '.hc-card{position:relative;cursor:pointer;flex:0 0 12.1%;min-width:0;margin-right:1.8%;border-radius:.45em}',
        '.hc-cover{position:relative;overflow:hidden;padding-top:146%;border-radius:.45em;background:linear-gradient(150deg,#345e69,#153441);color:#f7ce86}',
        '.hc-card:nth-child(3n+2) .hc-cover{background:linear-gradient(150deg,#93414b,#432434)}.hc-card:nth-child(3n) .hc-cover{background:linear-gradient(150deg,#437966,#163837)}',
        '.hc-cover svg{position:absolute;top:32%;left:25%;width:50%;opacity:.6}.hc-cover img{position:absolute;inset:0;left:0;top:0;width:100%;height:100%;object-fit:cover}',
        '.hc-card.focus .hc-cover{box-shadow:0 0 0 .17em #081922,0 0 0 .37em #ffe2a1}.hc-card.focus .hc-caption{color:#ffe2a1}',
        '.hc-caption{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:.62em;font-size:.98em}',
        '.hc-tag{position:absolute;left:.55em;bottom:.54em;background:#0c3437;color:#fff3cb;border-radius:.26em;padding:.26em .51em;font-size:.8em;font-weight:bold}',
        '.hc-empty{padding:2em 4%;color:#c1d5d8;font-size:1.2em;line-height:1.45;max-width:45em}',
        '@media(max-aspect-ratio:4/3){.hc{font-size:1.8vw}.hc-card{flex-basis:18%}.hc-hero{height:36%}.hc-copy{width:70%}.hc-shade{background:linear-gradient(0deg,#081922,transparent 35%),linear-gradient(90deg,#0b2230 25%,rgba(11,34,48,.8) 60%,transparent)}}',
        '@media(max-aspect-ratio:4/5){.hc{font-size:3.1vw}.hc-copy{width:92%;top:55%}.hc-card{flex-basis:30%}.hc-night,.hc-pic{width:100%}.hc-shade{background:linear-gradient(0deg,#081922,rgba(8,25,34,.65) 80%,transparent)}.hc-hero{height:32%}.hc-bar{flex-wrap:wrap}.hc-btn{font-size:.86em;margin:.35em .32em;padding:.67em}.hc-status{width:100%;padding:.4em}}'
    ].join('\n');

    function node(parent, name, text) {
        var el = document.createElement('div');
        el.className = 'hc-' + name;
        if (text) el.textContent = text;
        parent.appendChild(el);
        return el;
    }

    function picture(parent, path, size, name) {
        if (!path || !L.Api.img) return;
        var img = document.createElement('img');
        img.alt = '';
        img.className = name;
        img.onerror = function () { if (img.parentNode) img.parentNode.removeChild(img); };
        if (size === 'w342') img.loading = 'lazy';
        img.src = L.Api.img(path, size);
        parent.appendChild(img);
    }

    function Holidays() {
        var root = document.createElement('div');
        root.className = 'hc';
        var hero = node(root, 'hero');
        hero.innerHTML = night();
        var frame = node(hero, 'frame');
        node(hero, 'shade');
        var copy = node(hero, 'copy');
        var brand = node(copy, 'brand');
        var title = node(copy, 'title'), meta = node(copy, 'meta'), desc = node(copy, 'desc');
        var bar = node(root, 'bar'), status, empty;
        var list = node(root, 'list');
        var buttons = [], rows = [], visible = [];
        var selected, featured, active = false, strict = true, browsing = false;
        var russianButton, allButton, dailyButton;
        var C = L.Controller, catalogue = new Catalogue(update);

        function showDaily() {
            browsing = false;
            var pool = catalogue.entries.slice(0, BATCH).filter(function (e) {
                return !strict || e.proof || e.domestic;
            });
            feature(daily(pool, new Date()) || (visible.length ? visible[0].entry : null));
        }

        function openMovie(entry) {
            var m = entry.movie;
            L.Activity.push({component: 'full', method: 'movie', id: m.id, source: entry.source,
                card: m, url: '', page: 1, title: m.title});
        }

        function feature(entry) {
            brand.innerHTML = icon + (entry && !browsing ? 'Фильм дня' : 'Время чудес');
            if (entry !== featured) {
                frame.textContent = '';
                if (entry) picture(frame, entry.movie.backdrop_path, 'w1280', 'hc-pic');
            }
            featured = entry;
            var m = entry && entry.movie;
            var proof = entry && entry.proof;
            title.textContent = m ? m.title : TITLE;
            title.className = 'hc-title' + (title.textContent.length > 27 ? ' long' : '');
            meta.textContent = m ? m.release_date.slice(0, 4) +
                (m.vote_average > 0 ? '   ·   TMDB ' + Number(m.vote_average).toFixed(1) : '') + '   ·   ' +
                (entry.domestic ? 'Оригинал RU' : proof ? proof.label + (proof.tracker ? '   ·   ' + proof.tracker : '') :
                    entry.error ? 'Ошибка проверки звука' : 'Дубляж не подтверждён') : 'Зимняя коллекция';
            desc.textContent = m ? m.overview || m.original_title || '' :
                'Включайте гирлянды, заваривайте какао и выбирайте кино на вечер.';
        }

        function ownsControl() {
            var current = C.enabled();
            return active && (current.controller ? current.controller === control : current.name === 'content');
        }

        function reveal(el) {
            var strip = el.parentNode;
            var margin = strip.clientWidth * .04;
            if (el.offsetLeft < strip.scrollLeft + margin) strip.scrollLeft = el.offsetLeft - margin;
            else if (el.offsetLeft + el.offsetWidth > strip.scrollLeft + strip.clientWidth - margin) {
                strip.scrollLeft = el.offsetLeft + el.offsetWidth + margin - strip.clientWidth;
            }
            if (el.entry) {
                browsing = true;
                list.scrollTop = strip.parentNode.offsetTop;
                feature(el.entry);
            } else if (el === dailyButton && browsing) showDaily();
        }

        function focus(el) {
            if (!el) return;
            selected = el;
            reveal(el);
            if (ownsControl()) C.collectionFocus(el, root);
        }

        function bind(el, action) {
            el.classList.add('selector');
            el.addEventListener('hover:enter', function () {
                selected = el;
                action();
            });
            el.addEventListener('hover:focus', function () {
                selected = el;
                reveal(el);
            });
            el.addEventListener('hover:hover', function () {
                if (el.entry) {
                    browsing = true;
                    feature(el.entry);
                    nearEnd(el);
                }
            });
            return el;
        }

        function button(text, action) {
            var el = bind(node(bar, 'btn', text), action);
            buttons.push(el);
            return el;
        }

        function resetRows() {
            list.textContent = '';
            browsing = false;
            visible = [];
            rows = themes.map(function (theme) {
                var row = node(list, 'row');
                row.style.display = 'none';
                node(row, 'label', theme.name);
                var strip = node(row, 'strip');
                var state = {strip: strip, cards: [], requested: 0};
                strip.addEventListener('scroll', function () {
                    if (strip.scrollLeft > 0 && strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - strip.clientWidth * .2) {
                        nearEnd(state.cards[state.cards.length - 1]);
                    }
                });
                return state;
            });
            empty = node(list, 'empty');
            feature(null);
        }

        function addCard(entry) {
            var row = rows[entry.row], m = entry.movie;
            row.strip.parentNode.style.display = '';
            var el = bind(node(row.strip, 'card'), function () { openMovie(entry); });
            el.entry = entry;
            var cover = node(el, 'cover');
            cover.innerHTML = icon;
            picture(cover, m.poster_path, 'w342', 'hc-poster');
            node(el, 'caption', m.title);
            row.cards.push(el);
            visible.push(el);
            entry.card = el;
        }

        function display(entry) {
            if (strict && !entry.proof && !entry.domestic) return;
            if (!entry.card || !list.contains(entry.card)) addCard(entry);
            if ((entry.domestic || entry.proof) && !entry.card.querySelector('.hc-tag')) {
                node(entry.card.firstChild, 'tag', entry.domestic ? 'Оригинал RU' :
                    entry.proof.label === 'Дубляж RU' ? 'RU DUB' : 'D · RU?');
            }
            if (featured === entry) feature(entry);
        }

        function update(entry) {
            if (entry) display(entry);
            else catalogue.entries.forEach(display);
            var total = catalogue.entries.length;
            var info = visible.length + ' из ' + total;
            if (catalogue.loading) info = 'Ищем фильмы…';
            else if (!catalogue.enabled) info = 'Парсер выключен';
            else if (catalogue.halted) info = 'Парсер недоступен';
            else if (catalogue.busy()) info = 'Проверено ' + catalogue.checked + ' из ' + catalogue.foreign;
            else if (catalogue.errors) info += '  ·  Ошибок ' + catalogue.errors;
            if (catalogue.fallback) info += '  ·  CUB';
            status.textContent = info;
            russianButton.classList.toggle('on', strict);
            allButton.classList.toggle('on', !strict);
            empty.style.display = visible.length ? 'none' : '';
            if (!visible.length) {
                if (catalogue.loading) empty.textContent = 'Собираем зимнюю коллекцию…';
                else if (!total && catalogue.failedLists) empty.textContent = 'Не удалось загрузить каталог. Проверьте доступ к TMDB или CUB и нажмите «Обновить».';
                else if (strict && !catalogue.enabled) empty.textContent = 'Для проверки дубляжа включите и настройте парсер в настройках Lampa. Без проверки доступен раздел «Все фильмы».';
                else if (strict && catalogue.halted) empty.textContent = 'Парсер не отвечает. Проверьте его настройки и нажмите «Обновить». Можно также открыть «Все фильмы».';
                else if (catalogue.busy()) empty.textContent = 'Ищем русскую дорожку по меткам дубляжа в раздачах…';
                else empty.textContent = (strict ? 'Раздач с меткой русского дубляжа пока нет.' : 'Подборка пуста.') +
                    (catalogue.hasMore() ? ' Нажмите «Ещё», чтобы продолжить поиск.' : '');
            }
            if (!browsing && visible.length && (!featured || !catalogue.busy())) {
                showDaily();
            }
            if (ownsControl() && (!entry || entry.card)) {
                C.collectionSet(root);
                focus(selected);
            }
        }

        function mode(value) {
            strict = value;
            selected = strict ? russianButton : allButton;
            resetRows();
            update();
        }

        function nearEnd(el, retry) {
            if (!el || !el.entry) return;
            var index = el.entry.row, row = rows[index];
            var length = row.cards.length;
            if (row.cards.indexOf(el) < length - 3 || (row.requested === length && (!retry || catalogue.busy()))) return;
            row.requested = length;
            catalogue.nearEnd(index);
        }

        function move(dx, dy) {
            var lines = [buttons];
            rows.forEach(function (row) { if (row.cards.length) lines.push(row.cards); });
            var y = selected.entry ? lines.indexOf(rows[selected.entry.row].cards) : 0;
            var x = lines[y].indexOf(selected);
            if (x + dx < 0) return C.toggle('menu');
            if (y + dy < 0) return C.toggle('head');
            if (y + dy >= lines.length) return;
            if (dy && !y) x = 0;
            if (dy && y === 1 && dy < 0) x = strict ? 1 : 2;
            var next = lines[y + dy];
            focus(next[Math.min(x + dx, next.length - 1)]);
            if (dx >= 0) nearEnd(selected, dx > 0 && x === next.length - 1);
        }

        var control = {
            toggle: function () { C.collectionSet(root); focus(selected); },
            up: function () { move(0, -1); },
            down: function () { move(0, 1); },
            left: function () { move(-1, 0); },
            right: function () { move(1, 0); },
            back: function () { L.Activity.backward(); }
        };

        this.create = function () {
            dailyButton = button('Фильм дня', function () {
                if (browsing) showDaily();
                if (featured) openMovie(featured);
                else L.Noty.show('Пока нет фильмов для выбора');
            });
            selected = dailyButton;
            russianButton = button('На русском', function () { mode(true); });
            allButton = button('Все фильмы', function () { mode(false); });
            button('Наугад', function () {
                if (!visible.length) return L.Noty.show('Пока нет фильмов для выбора');
                var index = Math.floor(Math.random() * visible.length);
                if (visible[index].entry === featured) index = (index + 1) % visible.length;
                focus(visible[index]);
            });
            button('Ещё', function () {
                if (catalogue.busy()) return L.Noty.show('Дождитесь окончания поиска');
                if (!catalogue.hasMore()) return L.Noty.show('Все фильмы уже загружены');
                catalogue.more();
            });
            button('Обновить', function () {
                if (catalogue.busy()) return L.Noty.show('Поиск уже идёт');
                resetRows();
                catalogue.reset(true);
            });
            status = node(bar, 'status');
            resetRows();
            catalogue.reset();
            this.activity.loader(false);
        };
        this.resize = function () {
            var h = window.innerHeight - root.getBoundingClientRect().top;
            root.style.height = Math.max(1, h) + 'px';
            if (selected) reveal(selected);
        };
        this.start = function () {
            active = true;
            this.resize();
            C.add('content', control);
            C.toggle('content');
            catalogue.resume();
            update();
        };
        this.render = function (js) { return js ? root : window.$(root); };
        this.pause = this.stop = function () { active = false; catalogue.pause(); };
        this.destroy = function () {
            active = false;
            catalogue.destroy();
            root.textContent = '';
        };
    }

    function install() {
        if (document.getElementById(KEY)) return;
        var style = document.createElement('style');
        style.id = KEY;
        style.textContent = css;
        document.head.appendChild(style);
        L.Component.add(KEY, Holidays);
        function open() {
            L.Activity.push({title: TITLE, component: KEY, url: '', page: 1});
        }
        if (L.Menu && L.Menu.addButton) L.Menu.addButton(icon, TITLE, open);
        else {
            var item = window.$('<li class="menu__item selector"><div class="menu__ico">' + icon +
                '</div><div class="menu__text">' + TITLE + '</div></li>');
            item.on('hover:enter', open);
            window.$('.menu .menu__list').eq(0).append(item);
        }
    }

    if (window.appready) install();
    else L.Listener.follow('app', function (e) { if (e.type === 'ready') install(); });
})(window);


