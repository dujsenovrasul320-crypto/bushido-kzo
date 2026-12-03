require('dotenv').config();
const express=require('express'), session=require('express-session'), helmet=require('helmet');
const bcrypt=require('bcryptjs'), Database=require('better-sqlite3'), multer=require('multer');
const path=require('path'), fs=require('fs');
const app=express(), db=new Database('bushido.sqlite');
app.set('trust proxy', 1);
const PORT=process.env.PORT||3000, WA=(process.env.WHATSAPP_NUMBER||'77059811144').replace(/\D/g,'');
if(!process.env.SESSION_SECRET) console.warn('WARNING: set SESSION_SECRET in production');
app.use(helmet({contentSecurityPolicy:false}));
app.use(express.json({limit:'2mb'}));
app.use(session({secret:process.env.SESSION_SECRET||'dev-only-change-me',resave:false,saveUninitialized:false,cookie:{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:8*60*60*1000}}));
fs.mkdirSync(path.join(__dirname,'public','uploads'),{recursive:true});
app.use('/uploads',express.static(path.join(__dirname,'public','uploads')));
app.use(express.static(path.join(__dirname,'public')));
db.exec(`CREATE TABLE IF NOT EXISTS admins(id INTEGER PRIMARY KEY, username TEXT UNIQUE, password_hash TEXT);
CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY AUTOINCREMENT, category TEXT NOT NULL, name_ru TEXT NOT NULL, name_kz TEXT NOT NULL, description_ru TEXT DEFAULT '', description_kz TEXT DEFAULT '', price INTEGER NOT NULL, image TEXT DEFAULT '', available INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY AUTOINCREMENT, customer TEXT, phone TEXT, address TEXT, comment TEXT, items TEXT NOT NULL, total INTEGER NOT NULL, status TEXT DEFAULT 'new', created_at TEXT DEFAULT CURRENT_TIMESTAMP);`);
const adminUser=process.env.ADMIN_USERNAME||'admin', adminPass=process.env.ADMIN_PASSWORD||'ChangeThisPassword123!';
const existing=db.prepare('SELECT id FROM admins WHERE username=?').get(adminUser);

if(existing){
  db.prepare('UPDATE admins SET password_hash=? WHERE username=?')
    .run(bcrypt.hashSync(adminPass,12),adminUser);
}else{
  db.prepare('INSERT INTO admins(username,password_hash) VALUES(?,?)')
    .run(adminUser,bcrypt.hashSync(adminPass,12));
}
if(!count){
 const rows=[
 ['pizza','Пепперони','Пепперони','', '',1800],['pizza','Болоньезе','Болоньезе','','',2000],['pizza','4 сезона','4 мезгіл','','',2000],['pizza','Маргарита','Маргарита','','',1500],['pizza','Сырная','Ірімшікті','','',1500],['pizza','Пицца с грибами','Саңырауқұлақты пицца','','',1700],['pizza','Куриная','Тауық еті қосылған','','',1700],
 ['sushi','Цезарь жареный','Қуырылған Цезарь','','',1700],['sushi','Краб жареный','Қуырылған краб','','',1700],['sushi','Капа-маки','Капа-маки','','',600],['sushi','Саке темпура','Саке темпура','','',1800],['sushi','Аляска','Аляска','','',1200],['sushi','Банито','Банито','','',1500],['sushi','Калифорния','Калифорния','','',1700],['sushi','Филадельфия','Филадельфия','','',2000],['sushi','Пирамида','Пирамида','','',1500],['sushi','Саке-маки','Саке-маки','','',1800],
 ['fries','Фри','Фри','','',600],['snacks','Наггетсы','Наггетстер','','',130],['snacks','Сырные шарики','Ірімшік шариктері','','',700],['snacks','Корн-дог','Корн-дог','','',150],['snacks','Сырные палочки','Ірімшік таяқшалары','','',290],['snacks','Пицца донер','Пицца донер','','',1600],
 ['wings','8 штук','8 дана','','',2660],['wings','12 штук','12 дана','','',3740],['wings','16 штук','16 дана','','',4820],['wings','30 штук','30 дана','','',8700],['wings','50 штук','50 дана','','',14300]
 ];
 const ins=db.prepare('INSERT INTO products(category,name_ru,name_kz,description_ru,description_kz,price) VALUES(?,?,?,?,?,?)');
 const tx=db.transaction(rows=>rows.forEach(r=>ins.run(...r)));tx(rows);
}
const auth=(req,res,next)=>req.session.admin?next():res.status(401).json({error:'Unauthorized'});
app.get('/api/config',(req,res)=>res.json({whatsapp:WA}));
app.get('/api/products',(req,res)=>res.json(db.prepare('SELECT * FROM products WHERE available=1 ORDER BY category,id').all()));
app.post('/api/orders',(req,res)=>{
 const {customer,phone,address,comment,items}=req.body||{};
 if(!Array.isArray(items)||!items.length||!customer||!phone||!address) return res.status(400).json({error:'Заполните имя, телефон, адрес и корзину'});
 let total=0, normalized=[];
 for(const item of items){const p=db.prepare('SELECT id,name_ru,price,available FROM products WHERE id=?').get(Number(item.id));const qty=Math.max(1,Math.min(50,Number(item.qty)||1));if(!p||!p.available)return res.status(400).json({error:'Одно из блюд недоступно'});total+=p.price*qty;normalized.push({id:p.id,name:p.name_ru,price:p.price,qty});}
 const info=db.prepare('INSERT INTO orders(customer,phone,address,comment,items,total) VALUES(?,?,?,?,?,?)').run(customer,phone,address,comment||'',JSON.stringify(normalized),total);
 res.json({ok:true,orderId:info.lastInsertRowid,total,whatsapp:WA});
});
app.post('/api/admin/login',(req,res)=>{const {username,password}=req.body||{};const a=db.prepare('SELECT * FROM admins WHERE username=?').get(username||'');if(!a||!bcrypt.compareSync(password||'',a.password_hash))return res.status(401).json({error:'Неверный логин или пароль'});req.session.admin={id:a.id,username:a.username};res.json({ok:true,username:a.username});});
app.post('/api/admin/logout',auth,(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get('/api/admin/me',(req,res)=>res.json({loggedIn:!!req.session.admin,username:req.session.admin?.username||null}));
app.get('/api/admin/products',auth,(req,res)=>res.json(db.prepare('SELECT * FROM products ORDER BY category,id').all()));
const upload=multer({storage:multer.diskStorage({destination:(req,file,cb)=>cb(null,path.join(__dirname,'public','uploads')),filename:(req,file,cb)=>cb(null,Date.now()+'-'+Math.random().toString(36).slice(2)+path.extname(file.originalname).toLowerCase())}),limits:{fileSize:5*1024*1024},fileFilter:(req,file,cb)=>cb(null,/^image\/(jpeg|png|webp)$/.test(file.mimetype))});
app.post('/api/admin/upload',auth,upload.single('image'),(req,res)=>{if(!req.file)return res.status(400).json({error:'Загрузите JPG, PNG или WEBP до 5 МБ'});res.json({url:'/uploads/'+req.file.filename});});
app.post('/api/admin/products',auth,(req,res)=>{const p=req.body||{};if(!p.name_ru||!p.name_kz||!p.category||!Number.isInteger(Number(p.price))||Number(p.price)<0)return res.status(400).json({error:'Проверьте название, категорию и цену'});const info=db.prepare('INSERT INTO products(category,name_ru,name_kz,description_ru,description_kz,price,image,available) VALUES(?,?,?,?,?,?,?,?)').run(p.category,p.name_ru,p.name_kz,p.description_ru||'',p.description_kz||'',Number(p.price),p.image||'',p.available===false?0:1);res.json({id:info.lastInsertRowid});});
app.put('/api/admin/products/:id',auth,(req,res)=>{const p=req.body||{};if(!p.name_ru||!p.name_kz||!p.category||!Number.isInteger(Number(p.price))||Number(p.price)<0)return res.status(400).json({error:'Проверьте поля'});db.prepare('UPDATE products SET category=?,name_ru=?,name_kz=?,description_ru=?,description_kz=?,price=?,image=?,available=? WHERE id=?').run(p.category,p.name_ru,p.name_kz,p.description_ru||'',p.description_kz||'',Number(p.price),p.image||'',p.available?1:0,req.params.id);res.json({ok:true});});
app.delete('/api/admin/products/:id',auth,(req,res)=>{db.prepare('DELETE FROM products WHERE id=?').run(req.params.id);res.json({ok:true});});
app.get('/api/admin/orders',auth,(req,res)=>res.json(db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 300').all()));
app.patch('/api/admin/orders/:id',auth,(req,res)=>{const allowed=['new','accepted','cooking','delivering','done','cancelled'];if(!allowed.includes(req.body.status))return res.status(400).json({error:'Invalid status'});db.prepare('UPDATE orders SET status=? WHERE id=?').run(req.body.status,req.params.id);res.json({ok:true});});
app.get('/admin',(req,res)=>res.sendFile(path.join(__dirname,'public','admin.html')));
app.listen(PORT,()=>console.log(`BUSHIDO KZO running on http://localhost:${PORT}`));
