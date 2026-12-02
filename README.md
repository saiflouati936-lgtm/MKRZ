# MKRZ v2.0 - Premium Community Platform

موقع مجتمعي عصري واحترافي تم إعادة بناؤه بالكامل بأحدث التقنيات والمعايير.

## ✨ المميزات الرئيسية

### 🎨 تصميم عصري متميز
- **نظام تصميم متكامل** مع Design Tokens للألوان، المسافات، الطباعة، الظلال
- **ثيم داكن فاخر** مع تدرجات لونية مدروسة وتأثيرات بصرية متقدمة
- **أنيميشن سلسة** باستخدام CSS Animations و Transitions مع احترام `prefers-reduced-motion`
- **Micro-interactions** على الأزرار، البطاقات، العناصر التفاعلية

### 📱 تجاوب كامل (Responsive)
- **Mobile First** approach مع نقاط توقف: 480px, 768px, 1024px, 1280px, 1536px
- **قوائم متنقلة** محسنة للجوال مع أنيميشن سلسة
- **شبكات مرنة** تتكيف مع جميع أحجام الشاشات

### ♿ إمكانية الوصول (Accessibility)
- **ARIA attributes** شاملة على جميع العناصر التفاعلية
- **Keyboard Navigation** كامل مع focus management
- **Skip Links** للتنقل السريع
- **Semantic HTML** صحيح
- **Color Contrast** متوافق مع WCAG AA

### ⚡ أداء محسن
- **Code Splitting** تلقائي مع esbuild
- **Lazy Loading** للصور والفيديوهات
- **CSS Minification** مع cssnano
- **JS Bundling & Minification** مع esbuild
- **Cache Headers** محسنة للأصول الثابتة

### 🔧 بنية كود حديثة
```
src/
├── components/       # مكونات UI قابلة لإعادة الاستخدام
│   ├── Navbar.js     # شريط التنقل مع البحث، القائمة، المستخدم
│   ├── Gallery.js    # معرض الوسائط مع الفلترة، البحث، الرفع
│   ├── Lightbox.js   # عارض وسائط كامل الشاشة مع زوم، تعليقات
│   ├── Chat.js       # شات عائم مع ردود، اقتباس، وقت حقيقي
│   ├── Crew.js       # عرض أعضاء الفريق
│   ├── Admin.js      # لوحة تحكم المشرف
│   ├── Reactions.js  # نظام ردود الفعل (إيموجي)
│   └── Comments.js   # نظام التعليقات
├── pages/            # صفحات التطبيق
│   ├── Home.js       # الصفحة الرئيسية
│   ├── Gallery.js    # صفحة المعرض
│   ├── Crew.js       # صفحة الفريق
│   └── Admin.js      # صفحة الإدارة
├── services/         # خدمات الخلفية
│   ├── supabase.js   # عميل Supabase
│   ├── auth.js       # إدارة المصادقة والجلسات
│   └── levels.js     # نظام المستويات والشارات
├── utils/            # دوال مساعدة
│   ├── helpers.js    # دوال مساعدة عامة
│   └── dom.js        # أدوات DOM خفيفة
└── styles/           # نظام التصميم
    ├── tokens.css    # Design Tokens (متغيرات CSS)
    ├── base.css      # Reset & Base styles
    ├── components.css # مكونات UI
    ├── layout.css    # تخطيط الصفحات
    └── overlays.css  # Modals, Lightbox, Toasts
```

## 🚀 التشغيل المحلي

### المتطلبات
- Node.js 18+
- متصفح حديث يدعم ES Modules

### التثبيت والتشغيل
```bash
# تثبيت التبعيات
npm install

# تشغيل خادم التطوير
npm run dev

# بناء للإنتاج
npm run build

# معاينة النسخة المبنية
npm run preview
```

سيعمل الموقع على `http://localhost:3000`

## 📦 النشر (Deployment)

### Netlify / Vercel / Cloudflare Pages
1. اربط المستودع
2. Build command: `npm run build`
3. Output directory: `dist`
4. سيتم النشر تلقائياً

### خادم ثابت تقليدي
```bash
npm run build
# انسخ محتويات مجلد dist إلى خادمك
```

## 🔧 التكوين

### متغيرات البيئة (Supabase)
في `src/services/supabase.js`:
```javascript
export const SUPABASE_CONFIG = {
  url: 'YOUR_SUPABASE_URL',
  anonKey: 'YOUR_ANON_KEY'
};
```

### جداول قاعدة البيانات المطلوبة
```sql
-- Profiles
create table profiles (
  id uuid primary key references auth.users,
  username text unique not null,
  avatar_url text,
  level int default 1,
  points int default 0,
  bio text,
  created_at timestamp with time zone default now()
);

-- Uploads tracking
create table uploads (
  id bigserial primary key,
  file_name text not null,
  user_id uuid references auth.users,
  username text,
  created_at timestamp with time zone default now()
);

-- Messages (Chat)
create table messages (
  id bigserial primary key,
  user_id uuid references auth.users,
  username text not null,
  content text not null,
  reply_to_id bigint references messages,
  reply_to_username text,
  reply_to_content text,
  created_at timestamp with time zone default now()
);

-- Reactions
create table reactions (
  id bigserial primary key,
  file_name text not null,
  user_id uuid references auth.users,
  emoji text not null,
  created_at timestamp with time zone default now(),
  unique(file_name, user_id)
);

-- Comments
create table comments (
  id bigserial primary key,
  file_name text not null,
  user_id uuid references auth.users,
  username text not null,
  content text not null,
  created_at timestamp with time zone default now()
);

-- Last seen (Notifications)
create table last_seen (
  user_id uuid primary key references auth.users,
  area text not null,
  seen_at timestamp with time zone default now(),
  primary key (user_id, area)
);

-- RPC for admin level setting
create function set_member_level(target_id uuid, new_level int)
returns void language plpgsql security definer as $$
begin
  update profiles set level = new_level where id = target_id;
end $$;
```

### Storage Buckets
- `media` - للصور والفيديوهات (public)
- `avatars` - للصور الرمزية (public)

## 🎯 الصفحات المتاحة

| الصفحة | المسار | الوصف |
|----------|--------|---------|
| الرئيسية | `/index.html` | Hero، إحصائيات، قائد الطاقم، معاينة حديثة |
| المعرض | `/gallery.html` | رفع، فلترة، بحث، لايت بوكس، تفاعلات |
| الفريق | `/friends.html` | بطاقات أعضاء مع المستويات والأفاتارات |
| الإدارة | `/admin.html` | إحصائيات، إدارة أعضاء، ملفات، رسائل (للمسؤول فقط) |

## 🧩 المكونات القابلة لإعادة الاستخدام

### أزرار (Buttons)
```html
<button class="btn btn-primary">رئيسي</button>
<button class="btn btn-secondary">ثانوي</button>
<button class="btn btn-outline">مخطط</button>
<button class="btn btn-ghost">شفاف</button>
<button class="btn btn-danger">خطر</button>
```

### بطاقات (Cards)
```html
<article class="card">
  <div class="card-media"><img src="..." alt=""></div>
  <div class="card-body">
    <h3 class="card-title">عنوان</h3>
    <p class="card-subtitle">وصف</p>
  </div>
  <div class="card-actions">
    <button class="btn btn-primary">إجراء</button>
  </div>
</article>
```

### شارات المستويات (Level Badges)
```html
<span class="level-badge level-1">برونزي</span>
<span class="level-badge level-5">ماسي</span>
<span class="level-badge level-8">الملك</span>
```

### توست (Toast Notifications)
```javascript
import { showToast } from './utils/helpers.js';
showToast('نجاح', 'تم الحفظ بنجاح', 'success');
showToast('خطأ', 'حدث خطأ ما', 'error');
showToast('تحذير', 'انتبه لهذا', 'warning');
showToast('معلومة', 'معلومة مفيدة', 'info');
```

## 🎨 تخصيص الثيم

عدل المتغيرات في `src/styles/tokens.css`:
```css
:root {
  --color-accent-primary: #your-color;
  --color-bg-primary: #your-dark-bg;
  --font-display: 'Your Font', sans-serif;
  --radius-lg: 16px;
  /* ... المزيد */
}
```

## 📝 نصائح التطوير

1. **استخدم المكونات الموجودة** - لا تكتب HTML مكرر
2. **اتبع نظام التصميم** - استخدم متغيرات CSS للالوان والمسافات
3. **اختبر التجاوب** - استخدم DevTools device toolbar
4. **تحقق من الوصولية** - استخدم axe DevTools أو Lighthouse
5. **الأداء** - صور WebP، lazy loading، minification

## 🐛 الإبلاغ عن المشاكل

إذا وجدت خطأ أو لديك اقتراح، يرجى فتح issue في المستودع.

## 📄 الترخيص

MIT License - حر للاستخدام والتعديل.

---

**تم تطوير MKRZ v2.0 بعناية ليكون منصة مجتمعية عصرية، سريعة، وقابلة للتوسع.** 🚀