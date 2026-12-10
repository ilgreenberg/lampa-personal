/* Lampa Personal v0.1.0 | Netflix Christmas */
(function (root, $) {
    'use strict';

    var Lampa = root.Lampa;
    var COMPONENT = 'lampa_personal_netflix_christmas';
    var config = {
        title: 'Новогодний Netflix',
        empty: 'За последние 90 дней новых праздничных фильмов Netflix не найдено',
        days: 90,
        ttl: 6 * 60 * 60 * 1000,
        region: 'US',
        language: 'ru-RU',
        keywords: [207317, 260365, 252123, 613],
        providers: [8, 1796],
        runtime: 41,
        finishedPercent: 90,
        timeout: 12000
    };
    var cache;

    if (!Lampa || !$ || root[COMPONENT]) return;
    root[COMPONENT] = true;

    function dateString(date) {
        return date.getFullYear() + '-' + ('0' + (date.getMonth() + 1)).slice(-2) +
            '-' + ('0' + date.getDate()).slice(-2);
    }

    function period(now) {
        var start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        start.setDate(start.getDate() - (config.days - 1));
        return { from: dateString(start), to: dateString(now) };
    }

    function fresh(range, now) {
        return cache && cache.date === range.to && now >= cache.saved && now - cache.saved < config.ttl;
    }

    function discover(range, page) {
        var query = {
            api_key: Lampa.TMDB.key(),
            language: config.language,
            watch_region: config.region,
            with_watch_providers: config.providers.join('|'),
            with_watch_monetization_types: 'flatrate|ads',
            with_keywords: config.keywords.join('|'),
            with_video: false,
            include_adult: false,
            'with_runtime.gte': config.runtime,
            'primary_release_date.gte': range.from,
            'primary_release_date.lte': range.to,
            sort_by: 'primary_release_date.desc',
            page: page
        };

        return Lampa.TMDB.api('discover/movie?' + Object.keys(query).map(function (key) {
            return key + '=' + encodeURIComponent(query[key]);
        }).join('&'));
    }

    function isMovie(card) {
        return card && Number(card.id) > 0 && !card.original_name && !card.first_air_date &&
            (!card.media_type || card.media_type === 'movie');
    }

    function normalize(rows, range) {
        var seen = Object.create(null);
        return rows.filter(function (card) {
            if (!isMovie(card) || !/^\d{4}-\d{2}-\d{2}$/.test(card.release_date) ||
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

    function Catalog() {
        var self = this;
        var controller = Lampa.Controller;
        var network = new Lampa.Reguest();
        var scroll = new Lampa.Scroll({ mask: true, over: true, step: 250 });
        var grid = $('<div class="category-full"></div>');
        var cards = [];
        var rows;
        var shown = [];
        var focused = false;
        var focusedId;
        var busy = false;
        var active = false;
        var failed = false;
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

        function showMessage(message, retry) {
            var panel = $('<div class="empty empty--list"><div class="empty__title"></div></div>');
            panel.find('.empty__title').text(message);
            if (retry) {
                var footer = $('<div class="empty__footer"></div>');
                var button = $('<div class="simple-button selector">Повторить запрос</div>');
                button.on('hover:enter', load);
                panel.append(footer.append(button));
            }
            scroll.append(panel);
        }

        function renderRows(force) {
            var visible = unwatched(rows);
            if (!force && visible.length === shown.length && visible.every(function (card, index) {
                return card === shown[index];
            })) return;

            shown = visible;
            clearScreen();

            if (!visible.length) {
                showMessage(config.empty);
            } else {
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
            updateFocus();
        }

        function load() {
            if (busy || !active) return;

            var ticket = ++revision;
            var now = new Date();
            var range = period(now);
            var collected = [];
            failed = false;
            rows = null;
            clearScreen();

            if (fresh(range, now.getTime())) {
                rows = cache.rows;
                renderRows(true);
                return;
            }

            busy = true;
            self.activity.loader(true);
            updateFocus();

            function finish() {
                busy = false;
                network.clear();
                self.activity.loader(false);
            }

            function fail() {
                if (ticket !== revision) return;
                finish();
                failed = true;
                showMessage('Не удалось загрузить подборку Netflix из TMDB', true);
                updateFocus();
            }

            function requestPage(page) {
                var url = discover(range, page);
                network.timeout(config.timeout);
                network.silent(url, function (reply) {
                    if (ticket !== revision) return;
                    if (!reply || !Array.isArray(reply.results) || typeof reply.total_pages !== 'number' ||
                        !(reply.total_pages >= 0)) {
                        fail();
                        return;
                    }

                    collected = collected.concat(reply.results);
                    if (page < Math.min(reply.total_pages, 500)) {
                        requestPage(page + 1);
                        return;
                    }

                    rows = normalize(collected, range);
                    cache = { date: range.to, saved: new Date().getTime(), rows: rows };
                    finish();
                    renderRows(true);
                }, fail);
            }

            if (Lampa.TMDB && typeof Lampa.TMDB.api === 'function' && typeof Lampa.TMDB.key === 'function') {
                requestPage(1);
            } else {
                fail();
            }
        }

        this.create = function () {
            scroll.minus();
            scroll.onScroll = reportVisibility;
            return this.render();
        };

        this.render = function (native) { return scroll.render(native); };

        this.start = function () {
            active = true;
            controller.add('content', {
                link: self,
                toggle: focus,
                left: function () { move('left', 'menu'); },
                right: function () { move('right'); },
                up: function () { move('up', 'head'); },
                down: function () { move('down'); },
                back: function () { Lampa.Activity.backward(); }
            });
            controller.toggle('content');
            var now = new Date();
            if (rows && fresh(period(now), now.getTime())) renderRows(false);
            else if (!failed) load();
        };

        this.stop = function () {
            active = false;
            if (busy) {
                revision++;
                busy = false;
                network.clear();
                self.activity.loader(false);
            }
        };

        this.destroy = function () {
            this.stop();
            clearScreen();
            scroll.destroy();
        };
    }

    function initialize() {
        var item = $('<li class="menu__item selector"><div class="menu__ico"></div>' +
            '<div class="menu__text"></div></li>');
        item.find('.menu__text').text(config.title);

        Lampa.Component.add(COMPONENT, Catalog);
        item.on('hover:enter', function () {
            var current = Lampa.Activity.active();
            if (current && current.component === COMPONENT) {
                Lampa.Controller.toggle('content');
                return;
            }
            Lampa.Activity.push({ url: '', component: COMPONENT, title: config.title, source: 'tmdb', page: 1 });
        });

        if (Lampa.Menu && Lampa.Menu.addElement) Lampa.Menu.addElement(item);
        else $('.menu .menu__list').eq(0).append(item);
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
