/* Lampa Personal v0.2.1 | Netflix Christmas */
(function (root, $) {
    'use strict';

    var Lampa = root.Lampa;
    var COMPONENT = 'lampa_personal_netflix_christmas';
    var DUB_SECTION = 'holiday-dub';
    var config = {
        title: 'Новогодний Netflix',
        empty: 'За последние 90 дней новых праздничных фильмов Netflix не найдено',
        days: 90,
        ttl: 6 * 60 * 60 * 1000,
        region: 'US',
        language: 'ru-RU',
        keywords: [207317, 260365, 252123, 613, 1991, 193048, 272698, 386817, 240515, 386830, 12200],
        providers: [8, 1796],
        runtime: 41,
        finishedPercent: 90,
        timeout: 12000
    };
    var settings = {
        period: { label: 'Период выхода', fallback: '90', values: {
            90: '90 дней', year: 'Год', five: '5 лет', all: 'Без ограничений'
        } },
        platform: { label: 'Платформа (США)', fallback: 'netflix', values: {
            netflix: 'Netflix', all: 'Все платформы'
        } },
        hide: { label: 'Скрывать просмотренные', fallback: true },
        rating: { label: 'Минимальный рейтинг TMDB', fallback: '0', values: {
            0: 'Без ограничений', 1: '1', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10'
        } },
        audio: { label: 'Озвучка', fallback: 'any', values: {
            any: 'Любая озвучка', russian: 'Подтверждённая русская озвучка', dub: 'Подтверждённый русский дубляж'
        } },
        evidence: { label: 'Ссылка на проверенные сведения об озвучке', fallback: '',
            description: 'Необязательный HTTPS-адрес JSON для дополнения встроенных сведений' }
    };
    var audioLabels = ['Озвучка не подтверждена', 'Русская дорожка', 'Русский закадровый перевод', 'Официальный русский дубляж'];
    var audioRanks = { audio: 1, voiceover: 2, dub: 3 };
    var builtInEvidence = [{
        tmdbId: 632856, providerId: 350, region: 'US', kind: 'audio', releaseDate: '2022-11-10',
        source: 'https://tv.apple.com/us/movie/spirited/umc.cmc.3lp7wqowerzdbej98tveildi3'
    }];
    var releasedDubs = [
        [508965, '2019-11-08', '957887'],
        [360920, '2018-11-08', '738499'],
        [62838, '2011-12-08', '497755'],
        [51052, '2011-11-10', '464090'],
        [17979, '2009-11-04', '391755'],
        [8871, '2000-11-17', '5056']
    ].map(function (film) {
        return { tmdbId: film[0], releaseDate: film[1], kind: 'dub', scope: 'film',
            source: 'https://www.kinopoisk.ru/film/' + film[2] + '/cast/' };
    });
    var pageCache = [];
    var evidenceCache;

    if (!Lampa || !$ || root[COMPONENT]) return;
    root[COMPONENT] = true;

    function dateString(date) {
        return date.getFullYear() + '-' + ('0' + (date.getMonth() + 1)).slice(-2) +
            '-' + ('0' + date.getDate()).slice(-2);
    }

    function settingName(key) { return COMPONENT + '_' + key; }

    function preferences() {
        var result = {};
        Object.keys(settings).forEach(function (key) {
            var option = settings[key];
            var storage = Lampa.Storage;
            var value = storage && typeof storage.field === 'function' ? storage.field(settingName(key)) : undefined;
            if (option.values) result[key] = Object.prototype.hasOwnProperty.call(option.values, value) ? String(value) : option.fallback;
            else if (key === 'hide') result[key] = value !== false && value !== 'false';
            else result[key] = typeof value === 'string' ? value.replace(/^\s+|\s+$/g, '') : '';
        });
        return result;
    }

    function period(now, mode) {
        var start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        if (mode === '90') start.setDate(start.getDate() - (config.days - 1));
        else if (mode !== 'all') {
            var year = now.getFullYear() - (mode === 'year' ? 1 : 5);
            var endOfMonth = new Date(year, now.getMonth() + 1, 0).getDate();
            start = new Date(year, now.getMonth(), Math.min(now.getDate(), endOfMonth));
        }
        return { from: mode === 'all' ? '' : dateString(start), to: dateString(now) };
    }

    function fresh(record, now) {
        return record && now >= record.saved && now - record.saved < config.ttl;
    }

    function discover(range, options, page) {
        var query = {
            api_key: Lampa.TMDB.key(),
            language: config.language,
            watch_region: config.region,
            with_watch_monetization_types: options.platform === 'netflix' ? 'flatrate|ads' : 'flatrate|ads|free|rent|buy',
            with_keywords: config.keywords.join('|'),
            with_video: false,
            include_adult: false,
            'with_runtime.gte': config.runtime,
            'primary_release_date.lte': range.to,
            sort_by: 'primary_release_date.desc',
            page: page
        };
        if (options.platform === 'netflix') query.with_watch_providers = config.providers.join('|');
        if (range.from) query['primary_release_date.gte'] = range.from;
        if (Number(options.rating)) query['vote_average.gte'] = options.rating;

        return Lampa.TMDB.api('discover/movie?' + Object.keys(query).map(function (key) {
            return key + '=' + encodeURIComponent(query[key]);
        }).join('&'));
    }

    function isDate(value) { return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value); }

    function isHttps(value) {
        return typeof value === 'string' && /^https:\/\/[a-z0-9.-]+(?::\d+)?(?:[/?#][^\s]*)?$/i.test(value);
    }

    function positiveId(value) { return typeof value === 'number' && isFinite(value) && value > 0 && value % 1 === 0; }

    function validEvidence(entry) {
        if (!entry || !positiveId(entry.tmdbId) || !isDate(entry.releaseDate) || !isHttps(entry.source)) return false;
        if (entry.scope === 'film') return entry.kind === 'dub';
        return !entry.scope && positiveId(entry.providerId) && typeof entry.region === 'string' &&
            /^[A-Z]{2}$/.test(entry.region) && (entry.kind === 'dub' || entry.kind === 'voiceover' ||
                entry.kind === 'audio' || entry.kind === 'original' || entry.kind === 'subtitles');
    }

    function audioIndex(entries, options, range, dubbed) {
        var result = Object.create(null);
        entries.forEach(function (entry) {
            if (entry.releaseDate < range.from || entry.releaseDate > range.to) return;
            if (dubbed ? entry.kind !== 'dub' : (entry.scope === 'film' || entry.region !== config.region ||
                (options.platform === 'netflix' && config.providers.indexOf(entry.providerId) < 0))) return;
            var item = result[entry.tmdbId] || (result[entry.tmdbId] = { rank: 0, date: entry.releaseDate });
            // A date mismatch needs verification in the source file before narrowing the query.
            if (item.date !== entry.releaseDate) return;
            item.rank = Math.max(item.rank, audioRanks[entry.kind] || 0);
            if (entry.kind === 'original') item.original = true;
            if (entry.kind === 'subtitles') item.subtitles = true;
        });
        return result;
    }

    function audioText(item, originalLanguage) {
        var text = audioLabels[item ? item.rank : 0];
        if ((item && item.original) || originalLanguage === 'ru') text += ' · русский оригинал';
        if (item && item.subtitles) text += ' · русские субтитры';
        return text;
    }

    function rememberPage(key, reply, now) {
        pageCache = pageCache.filter(function (entry) { return entry.key !== key && fresh(entry, now); });
        var entry = { key: key, reply: reply, saved: now };
        pageCache.push(entry);
        if (pageCache.length > 12) pageCache.shift();
        return entry;
    }

    function isMovie(card) {
        return card && Number(card.id) > 0 && !card.original_name && !card.first_air_date &&
            (!card.media_type || card.media_type === 'movie');
    }

    function normalize(rows, range) {
        var seen = Object.create(null);
        return rows.filter(function (card) {
            if (!isMovie(card) || !isDate(card.release_date) ||
                card.release_date < range.from || card.release_date > range.to || seen[Number(card.id)]) {
                return false;
            }
            seen[Number(card.id)] = true;
            return true;
        }).sort(function (a, b) {
            return b.release_date.localeCompare(a.release_date) || Number(a.id) - Number(b.id);
        });
    }

    function unwatched(rows) {
        var viewed = Object.create(null);
        var favorites = Lampa.Favorite;
        var timeline = Lampa.Timeline;

        if (favorites && typeof favorites.get === 'function') {
            try {
                var marked = favorites.get({ type: 'viewed' });
                if (Array.isArray(marked)) marked.forEach(function (card) {
                    if (isMovie(card) && (card.media_type === 'movie' || card.release_date || card.original_title) &&
                        (!card.source || card.source === 'tmdb' || card.source === 'cub')) {
                        viewed[Number(card.id)] = true;
                    }
                });
            } catch (error) {
                // Some builds expose favorites without a separate viewed list.
            }
        }

        return rows.filter(function (card) {
            if (viewed[Number(card.id)]) return false;
            if (card.original_title && timeline && typeof timeline.watched === 'function') {
                try {
                    var progress = Number(timeline.watched(card));
                    return !(progress >= config.finishedPercent && progress <= 100);
                } catch (error) {
                    // Leave the film visible if playback progress is unavailable.
                }
            }
            return true;
        });
    }

    function Catalog(object) {
        var dubbed = object.url === DUB_SECTION;
        var self = this;
        var controller = Lampa.Controller;
        var network = new Lampa.Reguest();
        var scroll = new Lampa.Scroll({ mask: true, over: true, step: 250 });
        var grid = $('<div class="category-full"></div>');
        var cards = [];
        var session;
        var shown = [];
        var focused = false;
        var focusedId;
        var busy = false;
        var active = false;
        var revision = 0;

        function reportVisibility() {
            if (active && Lampa.Layer && Lampa.Layer.visible) Lampa.Layer.visible(scroll.render(true));
        }

        function focus() {
            var view = scroll.render();
            if (view.find('.selector').length) {
                controller.collectionSet(view);
                controller.collectionFocus(focused, view);
            } else controller.clear();
            reportVisibility();
        }

        function updateFocus() {
            if (active && controller.enabled().name === 'content') focus();
        }

        function move(direction, fallback) {
            if (root.Navigator.canmove(direction)) root.Navigator.move(direction);
            else if (fallback) controller.toggle(fallback);
        }

        function clearScreen() {
            cards.forEach(function (card) { card.destroy(); });
            cards = [];
            focused = false;
            grid.empty();
            scroll.body().empty();
            scroll.reset();
        }

        function button(title, action) {
            var node = $('<div class="simple-button selector"></div>').text(title);
            node.on('hover:enter', action);
            node.on('hover:focus', function () { scroll.update(this); });
            return node;
        }

        function renderRows(force) {
            var data = session.data;
            var options = session.options;
            var visible = data ? data.rows : [];
            if (data && options.hide && visible.length) visible = unwatched(visible);
            if (!force && visible.length === shown.length && visible.every(function (card, index) {
                return card === shown[index];
            })) return;

            shown = visible;
            clearScreen();

            if (visible.length) {
                scroll.append(grid);
                visible.forEach(function (movie) {
                    var data = { source: 'tmdb', media_type: 'movie' };
                    Object.keys(movie).forEach(function (key) { data[key] = movie[key]; });

                    var card = Lampa.Maker && Lampa.Maker.make ? Lampa.Maker.make('Card', data) :
                        new Lampa.Card(data, { card_category: true });
                    card.create();
                    cards.push(card);

                    var node = card.render(true);
                    var element = $(node);
                    element.append($('<div class="card__age"></div>').text(dubbed ? 'Русский дубляж выпущен' :
                        audioText(session.audio[movie.id], movie.original_language)));
                    element.on('hover:focus', function () {
                        focused = node;
                        focusedId = movie.id;
                        scroll.update(node);
                    });
                    element.on('hover:enter', function () {
                        focused = node;
                        focusedId = movie.id;
                        Lampa.Activity.push({
                            url: '', component: 'full', id: movie.id, method: 'movie',
                            card: data, source: 'tmdb', page: 1
                        });
                    });
                    if (movie.id === focusedId) focused = node;
                    grid.append(element);
                });
            }

            var panel = $('<div class="empty empty--list"><div class="empty__title"></div></div>');
            var footer = $('<div class="empty__footer"></div>');
            var message = '';
            if (session.failedPage) {
                message = 'Не удалось загрузить страницу из TMDB';
                footer.append(button('Повторить запрос', function () { loadPage(session.failedPage); }));
            } else if (data && data.total > 1) {
                message = (visible.length ? '' : 'На этой странице нет подходящих фильмов. ') +
                    'Страница ' + data.page + ' из ' + data.total;
                if (data.page > 1) footer.append(button('Предыдущая страница', function () { loadPage(data.page - 1); }));
                if (data.page < data.total) {
                    var next = button('Следующая страница', function () { loadPage(data.page + 1); });
                    footer.append(next);
                    if (!visible.length) focused = next;
                }
            } else if (!visible.length && !session.evidenceFailed) {
                if (!session.range) message = 'Для этих настроек нет подтверждённых сведений об озвучке';
                else if (dubbed) message = 'По выбранным фильтрам праздничные фильмы с дубляжом не найдены';
                else message = options.period === '90' && options.platform === 'netflix' &&
                    options.audio === 'any' && options.rating === '0' ? config.empty : 'По выбранным фильтрам фильмы не найдены';
            }
            if (message) panel.find('.empty__title').text(message);
            if (session.evidenceFailed) {
                panel.append($('<div class="empty__descr"></div>').text('Не удалось загрузить файл сведений об озвучке'));
                footer.append(button('Повторить загрузку сведений', function () {
                    begin(session.options, session.base, session.signature);
                }));
            }
            if (message || session.evidenceFailed) scroll.append(panel.append(footer));
            updateFocus();
        }

        function loading() {
            busy = true;
            self.activity.loader(true);
            return ++revision;
        }

        function finish() {
            busy = false;
            network.clear();
            self.activity.loader(false);
        }

        function request(url, success, fail) {
            var ticket = loading();
            network.silent(url, function (payload) {
                if (ticket !== revision) return;
                finish();
                success(payload);
            }, function (error) {
                if (ticket !== revision) return;
                finish();
                fail(error);
            }, undefined, { timeout: config.timeout });
        }

        function loadDubbed(page, show, fail) {
            var ids = session.dubIds;
            var pageSize = 6;
            var selected = ids.slice((page - 1) * pageSize, page * pageSize);
            var rows = [];

            function next(index) {
                if (index === selected.length) {
                    show({ reply: { results: rows, total_pages: Math.ceil(ids.length / pageSize) },
                        saved: new Date().getTime() });
                    return;
                }
                var id = Number(selected[index]);
                var key = 'movie-keywords:' + id;
                var now = new Date().getTime();
                var cached = pageCache.filter(function (entry) { return entry.key === key && fresh(entry, now); })[0];

                function accept(movie) {
                    if (movie && isMovie(movie) && !movie.adult && !movie.video && Number(movie.runtime) >= config.runtime &&
                        movie.keywords.keywords.some(function (keyword) { return keyword && config.keywords.indexOf(keyword.id) >= 0; })) {
                        rows.push(movie);
                    }
                    next(index + 1);
                }

                if (cached) accept(cached.reply);
                else request(Lampa.TMDB.api('movie/' + id + '?append_to_response=keywords&language=' + config.language +
                    '&api_key=' + encodeURIComponent(Lampa.TMDB.key())), function (movie) {
                    if (!movie || movie.id !== id || !movie.keywords || !Array.isArray(movie.keywords.keywords)) {
                        fail();
                        return;
                    }
                    rememberPage(key, movie, new Date().getTime());
                    accept(movie);
                }, function (error) {
                    if (error && error.status === 404) {
                        rememberPage(key, null, new Date().getTime());
                        accept(null);
                    } else fail();
                });
            }

            next(0);
        }

        function loadPage(page) {
            if (busy || !active || !session.range) return;
            var options = session.options;
            var range = session.range;
            var key = JSON.stringify([session.base.to, range.from, range.to, options.platform, options.rating, page]);
            var now = new Date().getTime();
            var cached = !dubbed && pageCache.filter(function (entry) { return entry.key === key && fresh(entry, now); })[0];

            function show(entry) {
                var minimumRank = options.audio === 'dub' ? 3 : 1;
                var rows = normalize(entry.reply.results, range).filter(function (card) {
                    var stored = session.audio[card.id];
                    if (Number(options.rating) && !(Number(card.vote_average) >= Number(options.rating))) return false;
                    if (session.owners[card.id] && session.owners[card.id] < page) return false;
                    session.owners[card.id] = page;
                    return options.audio === 'any' || (stored && stored.rank >= minimumRank);
                });
                session.data = { page: page, total: Math.min(500, entry.reply.total_pages), rows: rows, saved: entry.saved };
                session.failedPage = 0;
                focusedId = undefined;
                renderRows(true);
            }

            function fail() {
                session.failedPage = page;
                renderRows(true);
            }

            if (cached) show(cached);
            else if (Lampa.TMDB && typeof Lampa.TMDB.api === 'function' && typeof Lampa.TMDB.key === 'function') {
                if (dubbed) {
                    loadDubbed(page, show, fail);
                    return;
                }
                request(discover(range, options, page), function (reply) {
                    if (!reply || !Array.isArray(reply.results) || typeof reply.total_pages !== 'number' ||
                        !isFinite(reply.total_pages) || reply.total_pages < 0 || reply.total_pages % 1) {
                        fail();
                        return;
                    }
                    show(rememberPage(key, reply, new Date().getTime()));
                }, fail);
            } else fail();
        }

        function begin(options, base, signature) {
            if (busy) return;
            clearScreen();
            shown = [];
            session = { options: options, base: base, signature: signature, owners: Object.create(null) };
            updateFocus();

            function apply(entries, failed) {
                var index = audioIndex((dubbed ? releasedDubs : builtInEvidence).concat(entries), options, base, dubbed);
                session.evidenceFailed = failed;
                session.audio = index;
                session.ready = true;
                session.range = base;
                if (dubbed) {
                    session.dubIds = Object.keys(index).sort(function (a, b) {
                        return index[b].date.localeCompare(index[a].date) || Number(a) - Number(b);
                    });
                } else if (options.audio !== 'any') {
                    var rank = options.audio === 'dub' ? 3 : 1;
                    var dates = Object.keys(index).filter(function (id) { return index[id].rank >= rank; })
                        .map(function (id) { return index[id].date; }).sort();
                    session.range = dates.length ? { from: dates[0], to: dates[dates.length - 1] } : null;
                }
                if (session.range) loadPage(1);
                else renderRows(true);
            }

            function evidenceFailed() { apply([], true); }

            var url = options.evidence;
            if (!url) apply([], false);
            else if (!isHttps(url)) evidenceFailed();
            else if (fresh(evidenceCache, new Date().getTime()) && evidenceCache.url === url) apply(evidenceCache.entries, false);
            else request(url, function (reply) {
                if (!reply || reply.version !== 1 || !Array.isArray(reply.entries) || reply.entries.length > 1000) {
                    evidenceFailed();
                    return;
                }
                var entries = reply.entries.filter(validEvidence);
                if (entries.length !== reply.entries.length) {
                    evidenceFailed();
                    return;
                }
                evidenceCache = { url: url, entries: entries, saved: new Date().getTime() };
                apply(entries, false);
            }, evidenceFailed);
        }

        this.create = function () {
            scroll.minus();
            scroll.onScroll = reportVisibility;
            return this.render();
        };

        this.render = function (native) { return scroll.render(native); };

        function refresh() {
            var now = new Date();
            var options = preferences();
            if (dubbed) {
                options.platform = 'all';
                options.period = 'all';
                options.audio = 'dub';
            }
            var base = period(now, options.period);
            var signature = JSON.stringify([options, base]);
            if (busy && session.signature !== signature) {
                revision++;
                finish();
            }
            if (!session || !session.ready || session.signature !== signature ||
                (session.data && !fresh(session.data, now.getTime())) ||
                (options.evidence && !session.evidenceFailed &&
                    (!fresh(evidenceCache, now.getTime()) || evidenceCache.url !== options.evidence))) {
                begin(options, base, signature);
            } else if (session.data) renderRows(false);
            else if (!session.failedPage && session.range) loadPage(1);
        }

        this.start = function () {
            active = true;
            controller.add('content', {
                link: self,
                toggle: function () { focus(); refresh(); },
                left: function () { move('left', 'menu'); },
                right: function () { move('right'); },
                up: function () { move('up', 'head'); },
                down: function () { move('down'); },
                back: function () { Lampa.Activity.backward(); }
            });
            controller.toggle('content');
        };

        this.stop = function () {
            active = false;
            if (busy) {
                revision++;
                finish();
            }
        };

        this.destroy = function () {
            this.stop();
            clearScreen();
            scroll.destroy();
        };
    }

    function registerSettings() {
        var api = Lampa.SettingsApi;
        if (!api || !api.addComponent || !api.addParam) return;
        api.addComponent({ component: COMPONENT, name: config.title, icon: '' });
        Object.keys(settings).forEach(function (key) {
            var option = settings[key];
            var param = { name: settingName(key), type: option.values ? 'select' : key === 'hide' ? 'trigger' : 'input',
                'default': option.fallback };
            if (option.values) param.values = option.values;
            if (key === 'evidence') param.placeholder = 'https://';
            api.addParam({ component: COMPONENT, param: param, field: { name: option.label, description: option.description } });
        });
    }

    function addMenuItem(url, title) {
        var item = $('<li class="menu__item selector"><div class="menu__ico"></div>' +
            '<div class="menu__text"></div></li>');
        item.find('.menu__text').text(title);
        item.on('hover:enter', function () {
            var current = Lampa.Activity.active();
            if (current && current.component === COMPONENT && (current.url || '') === url) {
                Lampa.Controller.toggle('content');
                return;
            }
            Lampa.Activity.push({ url: url, component: COMPONENT, title: title, source: 'tmdb', page: 1 });
        });

        if (Lampa.Menu && Lampa.Menu.addElement) Lampa.Menu.addElement(item);
        else $('.menu .menu__list').eq(0).append(item);
    }

    function initialize() {
        Lampa.Component.add(COMPONENT, Catalog);
        registerSettings();
        addMenuItem('', config.title);
        addMenuItem(DUB_SECTION, 'Праздничные фильмы с дубляжом');
    }

    function onReady(event) {
        if (event.type !== 'ready') return;
        if (Lampa.Listener.remove) Lampa.Listener.remove('app', onReady);
        if (!onReady.initialized) {
            onReady.initialized = true;
            initialize();
        }
    }

    if (root.appready) initialize();
    else Lampa.Listener.follow('app', onReady);
}(window, window.jQuery || window.$));
