import React, { createContext, useContext, useState } from 'react';

export type Language = 'ru' | 'en' | 'kk';

const STORAGE_KEY = 'secret_santa_lang';

export const LANGUAGE_OPTIONS: Array<{ code: Language; label: string }> = [
  { code: 'ru', label: 'Русский' },
  { code: 'en', label: 'English' },
  { code: 'kk', label: 'Қазақша' },
];

const DICT = {
  ru: {
    tabGroups: 'Группы',
    tabWishlist: 'Вишлист',
    tabChats: 'Чаты',
    tabProfile: 'Профиль',

    join: 'Войти',
    create: 'Создать',
    back: 'Назад',
    add: 'Добавить',
    share: 'Поделиться',
    save: 'Сохранить',
    saving: 'Сохраняем...',
    cancel: 'Отмена',
    delete: 'Удалить',
    notBtn: '- Нельзя',
    notToGiftLabel: 'Что не дарить',
    giftModalTitle: 'Подарок',
    giftLabel: 'Подарок',
    giftPlaceholder: 'Книга Гарри Поттер',
    optionalLabel: 'Детали',
    optionalPlaceholder: 'Новое издание / размер M',
    linkLabel: 'Ссылка',
    commentLabel: 'Комментарий',
    commentPlaceholder: 'Любые уточнения и пожелания',
    additionalPrefix: 'Детали:',
    commentsPrefix: 'Комментарий:',
    openLink: 'Открыть ссылку',
    sharedWithGroups: 'Доступно в группах',
    deleteWishConfirm: 'Удалить это желание?',
    deleteSharedWarning: 'Удалить желание и убрать его из групп:',
    myGroupWishlist: 'Мой вишлист для этой группы',
    privateWishlistHint: 'Выберите желания, которые увидит ваш Санта в этой группе.',
    addPersonalWishesFirst: 'Сначала добавьте желания в личный вишлист.',
    groupAvoidLabel: 'Что не дарить в этой группе',
    participantActions: 'Действия с участником',
    removeParticipant: 'Удалить участника',
    removeParticipantConfirm: 'Удалить участника',

    joinGroupTitle: 'Вход в группу',
    enterCode: 'Введите код',
    checkingCode: 'Проверяем код и добавляем в группу...',
    joinedOpening: 'Готово! Открываем группу...',

    createGroupTitle: 'Новая группа',
    groupNameLabel: 'Название группы',
    budgetLabel: 'Бюджет подарка',
    currencyLabel: 'Валюта',
    drawDateLabel: 'Дата жеребьёвки',
    giftDateLabel: 'День вручения',
    autoDrawLabel: 'Автожеребьёвка в назначенную дату',
    createGroupBtn: 'Создать группу',
    coverLabel: 'Обложка',
    uploadCover: 'Своя',
    cropCoverTitle: 'Область обложки',
    cropAvatarTitle: 'Область фото',
    cropHint: 'Передвигайте и приближайте фото',
    applyCrop: 'Готово',

    loadingGroups: 'Загрузка групп...',
    noGroupsTitle: 'Пока нет ни одной группы',
    noGroupsDesc: 'Создайте свою новогоднюю группу или вступите по коду приглашения',
    statusOpen: 'Набор открыт',
    statusDrawn: 'Жеребьёвка прошла',
    statusRevealed: 'Пары раскрыты ✨',

    profilePicture: 'Фото профиля',
    clickToChange: 'Нажмите, чтобы изменить',
    nameLabel: 'Имя',
    languageLabel: 'Язык',
    selectLanguage: 'Выберите язык',
    profileSaved: 'Профиль обновлён',
    snowfall: 'Новогодний снегопад',
    notifications: 'Уведомления',
    readAll: 'Прочитать все',
    noNotifications: 'Здесь будут приходить уведомления о жеребьёвке, сообщениях и дате вручения.',
    signOut: 'Выйти из аккаунта',

    deleteModalTitle: 'Удалить аккаунт?',
    deleteModalSubtitle: 'Вы уверены? Все данные будут удалены.',
    deleting: 'Удаление...',

    avoidTitle: 'Что точно не дарить',
    avoidPlaceholder: 'Например: без сладкого, аллергия на цитрус, размер одежды M',
    saveAvoid: 'Сохранить ограничения',
    emptyWishlist: 'Ваш вишлист пока пуст. Добавьте пару идей, чтобы Тайному Санте было проще выбрать подарок!',
    addFirstWish: 'Добавить первое желание',

    noChats: 'Анонимные чаты появятся автоматически сразу после проведения жеребьёвки в любой из ваших групп.',
    chatPlaceholder: 'Анонимное сообщение...',
    noMessagesYet: 'Сообщений пока нет.',
    tapToSendMessage: 'Нажмите, чтобы написать',
    groupPrefix: 'Группа:',
  },
  en: {
    tabGroups: 'Groups',
    tabWishlist: 'Wishlist',
    tabChats: 'Chats',
    tabProfile: 'Profile',

    join: 'Join',
    create: 'Create',
    back: 'Back',
    add: 'Add',
    share: 'Share',
    save: 'Save',
    saving: 'Saving...',
    cancel: 'Cancel',
    delete: 'Delete',
    notBtn: '- Not',
    notToGiftLabel: 'Not to Gift',
    giftModalTitle: 'Gift',
    giftLabel: 'Gift',
    giftPlaceholder: 'Harry Potter Book',
    optionalLabel: 'Optional',
    optionalPlaceholder: 'New Edition',
    linkLabel: 'Link',
    commentLabel: 'Comment',
    commentPlaceholder: 'Any wishes and clarifications',
    additionalPrefix: 'Additional:',
    commentsPrefix: 'Comments:',
    openLink: 'Open link',
    sharedWithGroups: 'Shared with groups',
    deleteWishConfirm: 'Delete this wish?',
    deleteSharedWarning: 'Delete this wish and remove it from groups:',
    myGroupWishlist: 'My wishlist for this group',
    privateWishlistHint: 'Select wishes your Santa can see in this group.',
    addPersonalWishesFirst: 'Add wishes to your personal wishlist first.',
    groupAvoidLabel: 'Do not gift in this group',
    participantActions: 'Participant actions',
    removeParticipant: 'Remove participant',
    removeParticipantConfirm: 'Remove participant',

    joinGroupTitle: 'Join Group',
    enterCode: 'Enter Code',
    checkingCode: 'Checking code and joining group...',
    joinedOpening: 'Joined! Opening group...',

    createGroupTitle: 'Create Group',
    groupNameLabel: 'Group Name',
    budgetLabel: 'Gift Budget',
    currencyLabel: 'Currency',
    drawDateLabel: 'Draw Date',
    giftDateLabel: 'Gift Day',
    autoDrawLabel: 'Auto-draw on scheduled date',
    createGroupBtn: 'Create Group',
    coverLabel: 'Cover',
    uploadCover: 'Upload',
    cropCoverTitle: 'Crop Cover',
    cropAvatarTitle: 'Crop Photo',
    cropHint: 'Drag and zoom to select area',
    applyCrop: 'Apply',

    loadingGroups: 'Loading groups...',
    noGroupsTitle: 'No groups yet',
    noGroupsDesc: 'Create your holiday group or join one with an invite code',
    statusOpen: 'Open',
    statusDrawn: 'Drawn',
    statusRevealed: 'Revealed ✨',

    profilePicture: 'Profile Picture',
    clickToChange: 'Click to change',
    nameLabel: 'Name',
    languageLabel: 'Language',
    selectLanguage: 'Select Language',
    profileSaved: 'Profile updated',
    snowfall: 'Festive Snowfall',
    notifications: 'Notifications',
    readAll: 'Mark all read',
    noNotifications: 'Draw updates, anonymous messages, and gift-day reminders will appear here.',
    signOut: 'Sign Out',

    deleteModalTitle: 'Do you want delete account ?',
    deleteModalSubtitle: 'Are you sure ?',
    deleting: 'Deleting...',

    avoidTitle: 'What NOT to gift',
    avoidPlaceholder: 'E.g. no sweets, citrus allergy, clothing size M',
    saveAvoid: 'Save preferences',
    emptyWishlist: 'Your wishlist is empty. Add a few ideas to help your Secret Santa!',
    addFirstWish: 'Add first wish',

    noChats: 'Anonymous chats will appear automatically once a draw is completed in any of your groups.',
    chatPlaceholder: 'Anonymous message...',
    noMessagesYet: 'No messages yet.',
    tapToSendMessage: 'Tap, to send message',
    groupPrefix: 'Group:',
  },
  kk: {
    tabGroups: 'Топтар',
    tabWishlist: 'Тілектер',
    tabChats: 'Чаттар',
    tabProfile: 'Профиль',

    join: 'Кіру',
    create: 'Құру',
    back: 'Артқа',
    add: 'Қосу',
    share: 'Бөлісу',
    save: 'Сақтау',
    saving: 'Сақталуда...',
    cancel: 'Бас тарту',
    delete: 'Жою',
    notBtn: '- Жоқ',
    notToGiftLabel: 'Сыйламау',
    giftModalTitle: 'Сыйлық',
    giftLabel: 'Сыйлық',
    giftPlaceholder: 'Гарри Поттер кітабы',
    optionalLabel: 'Қосымша',
    optionalPlaceholder: 'Жаңа басылым / өлшем M',
    linkLabel: 'Сілтеме',
    commentLabel: 'Түсініктеме',
    commentPlaceholder: 'Кез келген тілек пен нақтылау',
    additionalPrefix: 'Қосымша:',
    commentsPrefix: 'Түсініктеме:',
    openLink: 'Сілтемені ашу',
    sharedWithGroups: 'Топтарда бөлісілген',
    deleteWishConfirm: 'Бұл тілекті жоясыз ба?',
    deleteSharedWarning: 'Тілекті жойып, топтардан алып тастау:',
    myGroupWishlist: 'Осы топтағы тілектерім',
    privateWishlistHint: 'Осы топтағы Санта көретін тілектерді таңдаңыз.',
    addPersonalWishesFirst: 'Алдымен жеке тілектер тізіміне тілек қосыңыз.',
    groupAvoidLabel: 'Осы топта не сыйламау керек',
    participantActions: 'Қатысушы әрекеттері',
    removeParticipant: 'Қатысушыны жою',
    removeParticipantConfirm: 'Қатысушыны жоясыз ба',

    joinGroupTitle: 'Топқа кіру',
    enterCode: 'Кодты енгізіңіз',
    checkingCode: 'Код тексерілуде...',
    joinedOpening: 'Дайын! Топ ашылуда...',

    createGroupTitle: 'Жаңа топ',
    groupNameLabel: 'Топ атауы',
    budgetLabel: 'Сыйлық бюджеті',
    currencyLabel: 'Валюта',
    drawDateLabel: 'Жеребе күні',
    giftDateLabel: 'Табыстау күні',
    autoDrawLabel: 'Белгіленген күні автожеребе',
    createGroupBtn: 'Топ құру',
    coverLabel: 'Мұқаба',
    uploadCover: 'Өз суреті',
    cropCoverTitle: 'Мұқабаны қию',
    cropAvatarTitle: 'Суретті қию',
    cropHint: 'Аймақты таңдау үшін жылжытып үлкейтіңіз',
    applyCrop: 'Дайын',

    loadingGroups: 'Топтар жүктелуде...',
    noGroupsTitle: 'Әзірге топтар жоқ',
    noGroupsDesc: 'Жаңа жылдық топ құрыңыз немесе шақыру кодымен кіріңіз',
    statusOpen: 'Қабылдау ашық',
    statusDrawn: 'Жеребе өтті',
    statusRevealed: 'Жұптар ашылды ✨',

    profilePicture: 'Профиль суреті',
    clickToChange: 'Өзгерту үшін басыңыз',
    nameLabel: 'Аты-жөні',
    languageLabel: 'Тіл',
    selectLanguage: 'Тілді таңдаңыз',
    profileSaved: 'Профиль сақталды',
    snowfall: 'Жаңа жылдық қар',
    notifications: 'Хабарламалар',
    readAll: 'Бәрін оқу',
    noNotifications: 'Жеребе, жасырын хаттар және сыйлық күні туралы хабарламалар осында болады.',
    signOut: 'Аккаунттан шығу',

    deleteModalTitle: 'Аккаунтты жоясыз ба?',
    deleteModalSubtitle: 'Сенімдісіз бе?',
    deleting: 'Жойылуда...',

    avoidTitle: 'Нені сыйламау керек',
    avoidPlaceholder: 'Мысалы: тәттісіз, цитрусқа аллергия, киім өлшемі M',
    saveAvoid: 'Шектеулерді сақтау',
    emptyWishlist: 'Тілектер тізімі бос. Құпия Аяз атаға көмектесу үшін идеялар қосыңыз!',
    addFirstWish: 'Алғашқы тілекті қосу',

    noChats: 'Кез келген топта жеребе өткен соң жасырын чаттар автоматты түрде ашылады.',
    chatPlaceholder: 'Жасырын хабарлама...',
    noMessagesYet: 'Әзірге хабарламалар жоқ.',
    tapToSendMessage: 'Жазу үшін басыңыз',
    groupPrefix: 'Топ:',
  },
} as const;

export type TranslationKeys = keyof typeof DICT.ru;

interface I18nContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  t: (key: TranslationKeys) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function getInitialLang(): Language {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === 'ru' || saved === 'en' || saved === 'kk') return saved;
  return 'ru';
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Language>(getInitialLang);

  const setLang = (next: Language) => {
    setLangState(next);
    localStorage.setItem(STORAGE_KEY, next);
  };

  const t = (key: TranslationKeys) => DICT[lang][key] || DICT.ru[key];

  return <I18nContext.Provider value={{ lang, setLang, t }}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
