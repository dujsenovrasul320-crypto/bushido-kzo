require('dotenv').config();

const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
const db = new Database('bushido.sqlite');

const PORT = process.env.PORT || 3000;
const WA = (process.env.WHATSAPP_NUMBER || '77059811144').replace(/\D/g, '');

app.set('trust proxy', 1);

if (!process.env.SESSION_SECRET) {
    console.warn('WARNING: SESSION_SECRET is not configured');
}

if (!process.env.ADMIN_PASSWORD) {
    console.warn('WARNING: ADMIN_PASSWORD is not configured');
}

app.use(helmet({
    contentSecurityPolicy: false
}));

app.use(express.json({
    limit: '2mb'
}));

app.use(session({
    secret: process.env.SESSION_SECRET || 'dev-only-change-me',
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: 8 * 60 * 60 * 1000
    }
}));

// Папка для фотографий
const uploadDir = path.join(__dirname, 'public', 'uploads');

fs.mkdirSync(uploadDir, {
    recursive: true
});

app.use('/uploads', express.static(uploadDir));
app.use(express.static(path.join(__dirname, 'public')));

// Создание таблиц
db.exec(`
CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY,
    username TEXT UNIQUE,
    password_hash TEXT
);

CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category TEXT NOT NULL,
    name_ru TEXT NOT NULL,
    name_kz TEXT NOT NULL,
    description_ru TEXT DEFAULT '',
    description_kz TEXT DEFAULT '',
    price INTEGER NOT NULL,
    image TEXT DEFAULT '',
    available INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer TEXT,
    phone TEXT,
    address TEXT,
    comment TEXT,
    items TEXT NOT NULL,
    total INTEGER NOT NULL,
    status TEXT DEFAULT 'new',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`);

// Настройки администратора
const adminUser = process.env.ADMIN_USERNAME || 'admin';
const adminPass = process.env.ADMIN_PASSWORD || 'ChangeThisPassword123!';

// Создание или обновление администратора
const existing = db.prepare(
    'SELECT * FROM admins WHERE username = ?'
).get(adminUser);

if (existing) {
    const passwordMatches = bcrypt.compareSync(
        adminPass,
        existing.password_hash
    );

    if (!passwordMatches) {
        db.prepare(
            'UPDATE admins SET password_hash = ? WHERE username = ?'
        ).run(
            bcrypt.hashSync(adminPass, 12),
            adminUser
        );

        console.log('Admin password updated');
    }
} else {
    db.prepare(
        'INSERT INTO admins(username, password_hash) VALUES(?, ?)'
    ).run(
        adminUser,
        bcrypt.hashSync(adminPass, 12)
    );

    console.log('Admin created');
}

// Начальные товары
const count = db.prepare(
    'SELECT COUNT(*) AS n FROM products'
).get().n;

if (!count) {

    const rows = [

        ['pizza', 'Пепперони', 'Пепперони', '', '', 1800],
        ['pizza', 'Болоньезе', 'Болоньезе', '', '', 2000],
        ['pizza', '4 сезона', '4 мезгіл', '', '', 2000],
        ['pizza', 'Маргарита', 'Маргарита', '', '', 1500],
        ['pizza', 'Сырная', 'Ірімшікті', '', '', 1500],
        ['pizza', 'Пицца с грибами', 'Саңырауқұлақты пицца', '', '', 1700],
        ['pizza', 'Куриная', 'Тауық еті қосылған', '', '', 1700],

        ['sushi', 'Цезарь жареный', 'Қуырылған Цезарь', '', '', 1700],
        ['sushi', 'Краб жареный', 'Қуырылған краб', '', '', 1700],
        ['sushi', 'Капа-маки', 'Капа-маки', '', '', 600],
        ['sushi', 'Саке темпура', 'Саке темпура', '', '', 1800],
        ['sushi', 'Аляска', 'Аляска', '', '', 1200],
        ['sushi', 'Банито', 'Банито', '', '', 1500],
        ['sushi', 'Калифорния', 'Калифорния', '', '', 1700],
        ['sushi', 'Филадельфия', 'Филадельфия', '', '', 2000],
        ['sushi', 'Пирамида', 'Пирамида', '', '', 1500],
        ['sushi', 'Саке-маки', 'Саке-маки', '', '', 1800],

        ['fries', 'Фри', 'Фри', '', '', 600],

        ['snacks', 'Наггетсы', 'Наггетстер', '', '', 130],
        ['snacks', 'Сырные шарики', 'Ірімшік шариктері', '', '', 700],
        ['snacks', 'Корн-дог', 'Корн-дог', '', '', 150],
        ['snacks', 'Сырные палочки', 'Ірімшік таяқшалары', '', '', 290],
        ['snacks', 'Пицца донер', 'Пицца донер', '', '', 1600],

        ['wings', '8 штук', '8 дана', '', '', 2660],
        ['wings', '12 штук', '12 дана', '', '', 3740],
        ['wings', '16 штук', '16 дана', '', '', 4820],
        ['wings', '30 штук', '30 дана', '', '', 8700],
        ['wings', '50 штук', '50 дана', '', '', 14300]

    ];

    const insert = db.prepare(`
        INSERT INTO products
        (category, name_ru, name_kz, description_ru, description_kz, price)
        VALUES (?, ?, ?, ?, ?, ?)
    `);

    const transaction = db.transaction(items => {
        items.forEach(item => insert.run(...item));
    });

    transaction(rows);
}

// Проверка авторизации
const auth = (req, res, next) => {
    if (req.session && req.session.admin) {
        return next();
    }

    return res.status(401).json({
        error: 'Unauthorized'
    });
};

// Конфигурация
app.get('/api/config', (req, res) => {
    res.json({
        whatsapp: WA
    });
});

// Список товаров
app.get('/api/products', (req, res) => {
    const products = db.prepare(`
        SELECT * FROM products
        WHERE available = 1
        ORDER BY category, id
    `).all();

    res.json(products);
});

// Создание заказа
app.post('/api/orders', (req, res) => {

    const {
        customer,
        phone,
        address,
        comment,
        items
    } = req.body || {};

    if (
        !Array.isArray(items) ||
        !items.length ||
        !customer ||
        !phone ||
        !address
    ) {
        return res.status(400).json({
            error: 'Заполните имя, телефон, адрес и корзину'
        });
    }

    let total = 0;
    const normalized = [];

    for (const item of items) {

        const product = db.prepare(`
            SELECT id, name_ru, price, available
            FROM products
            WHERE id = ?
        `).get(Number(item.id));

        const qty = Math.max(
            1,
            Math.min(50, Number(item.qty) || 1)
        );

        if (!product || !product.available) {
            return res.status(400).json({
                error: 'Одно из блюд недоступно'
            });
        }

        total += product.price * qty;

        normalized.push({
            id: product.id,
            name: product.name_ru,
            price: product.price,
            qty
        });
    }

    const info = db.prepare(`
        INSERT INTO orders
        (customer, phone, address, comment, items, total)
        VALUES (?, ?, ?, ?, ?, ?)
    `).run(
        customer,
        phone,
        address,
        comment || '',
        JSON.stringify(normalized),
        total
    );

    res.json({
        ok: true,
        orderId: info.lastInsertRowid,
        total,
        whatsapp: WA
    });
});

// Вход администратора
app.post('/api/admin/login', (req, res) => {

    const {
        username,
        password
    } = req.body || {};

    const admin = db.prepare(`
        SELECT * FROM admins
        WHERE username = ?
    `).get(username || '');

    if (
        !admin ||
        !bcrypt.compareSync(password || '', admin.password_hash)
    ) {
        return res.status(401).json({
            error: 'Неверный логин или пароль'
        });
    }

    req.session.regenerate(err => {

        if (err) {
            console.error('Session error:', err);

            return res.status(500).json({
                error: 'Ошибка создания сессии'
            });
        }

        req.session.admin = {
            id: admin.id,
            username: admin.username
        };

        req.session.save(err => {

            if (err) {
                console.error('Session save error:', err);

                return res.status(500).json({
                    error: 'Не удалось сохранить сессию'
                });
            }

            res.json({
                ok: true,
                username: admin.username
            });
        });
    });
});

// Выход
app.post('/api/admin/logout', auth, (req, res) => {
    req.session.destroy(() => {
        res.json({
            ok: true
        });
    });
});

// Проверка входа
app.get('/api/admin/me', (req, res) => {
    res.json({
        loggedIn: !!req.session.admin,
        username: req.session.admin?.username || null
    });
});

// Товары администратора
app.get('/api/admin/products', auth, (req, res) => {

    const products = db.prepare(`
        SELECT * FROM products
        ORDER BY category, id
    `).all();

    res.json(products);
});

// Загрузка фотографий
const upload = multer({

    storage: multer.diskStorage({

        destination: (req, file, cb) => {
            cb(null, uploadDir);
        },

        filename: (req, file, cb) => {

            const filename =
                Date.now() +
                '-' +
                Math.random().toString(36).slice(2) +
                path.extname(file.originalname).toLowerCase();

            cb(null, filename);
        }

    }),

    limits: {
        fileSize: 5 * 1024 * 1024
    },

    fileFilter: (req, file, cb) => {

        cb(
            null,
            /^image\/(jpeg|png|webp)$/.test(file.mimetype)
        );

    }

});

app.post(
    '/api/admin/upload',
    auth,
    upload.single('image'),
    (req, res) => {

        if (!req.file) {
            return res.status(400).json({
                error: 'Загрузите JPG, PNG или WEBP до 5 МБ'
            });
        }

        res.json({
            url: '/uploads/' + req.file.filename
        });
    }
);

// Добавление товара
app.post('/api/admin/products', auth, (req, res) => {

    const p = req.body || {};

    if (
        !p.name_ru ||
        !p.name_kz ||
        !p.category ||
        !Number.isInteger(Number(p.price)) ||
        Number(p.price) < 0
    ) {
        return res.status(400).json({
            error: 'Проверьте название, категорию и цену'
        });
    }

    const info = db.prepare(`
        INSERT INTO products
        (category, name_ru, name_kz, description_ru,
        description_kz, price, image, available)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
        p.category,
        p.name_ru,
        p.name_kz,
        p.description_ru || '',
        p.description_kz || '',
        Number(p.price),
        p.image || '',
        p.available === false ? 0 : 1
    );

    res.json({
        id: info.lastInsertRowid
    });
});

// Редактирование товара
app.put('/api/admin/products/:id', auth, (req, res) => {

    const p = req.body || {};

    if (
        !p.name_ru ||
        !p.name_kz ||
        !p.category ||
        !Number.isInteger(Number(p.price)) ||
        Number(p.price) < 0
    ) {
        return res.status(400).json({
            error: 'Проверьте поля'
        });
    }

    db.prepare(`
        UPDATE products SET
        category = ?,
        name_ru = ?,
        name_kz = ?,
        description_ru = ?,
        description_kz = ?,
        price = ?,
        image = ?,
        available = ?
        WHERE id = ?
    `).run(
        p.category,
        p.name_ru,
        p.name_kz,
        p.description_ru || '',
        p.description_kz || '',
        Number(p.price),
        p.image || '',
        p.available ? 1 : 0,
        req.params.id
    );

    res.json({
        ok: true
    });
});

// Удаление товара
app.delete('/api/admin/products/:id', auth, (req, res) => {

    db.prepare(`
        DELETE FROM products WHERE id = ?
    `).run(req.params.id);

    res.json({
        ok: true
    });
});

// Заказы
app.get('/api/admin/orders', auth, (req, res) => {

    const orders = db.prepare(`
        SELECT * FROM orders
        ORDER BY id DESC
        LIMIT 300
    `).all();

    res.json(orders);
});

// Изменение статуса заказа
app.patch('/api/admin/orders/:id', auth, (req, res) => {

    const allowed = [
        'new',
        'accepted',
        'cooking',
        'delivering',
        'done',
        'cancelled'
    ];

    if (!allowed.includes(req.body.status)) {
        return res.status(400).json({
            error: 'Invalid status'
        });
    }

    db.prepare(`
        UPDATE orders SET status = ?
        WHERE id = ?
    `).run(
        req.body.status,
        req.params.id
    );

    res.json({
        ok: true
    });
});

// Страница админки
app.get('/admin', (req, res) => {

    res.sendFile(
        path.join(__dirname, 'public', 'admin.html')
    );

});

// Обработка ошибок
app.use((err, req, res, next) => {

    console.error('Server error:', err);

    res.status(500).json({
        error: 'Внутренняя ошибка сервера'
    });

});

// Запуск
app.listen(PORT, () => {

    console.log(
        `BUSHIDO KZO running on port ${PORT}`
    );

});
