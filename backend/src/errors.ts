export type Lang = 'ru' | 'en' | 'kk';

export function normalizeLang(raw?: unknown): Lang {
  if (typeof raw !== 'string') return 'ru';
  const v = raw.trim().toLowerCase();
  if (v.startsWith('en')) return 'en';
  if (v.startsWith('kk') || v.startsWith('kz')) return 'kk';
  return 'ru';
}

const ERROR_DICT: Record<string, { en: string; kk: string }> = {
  // Auth
  'Требуется авторизация': { en: 'Authorization required', kk: 'Авторизация қажет' },
  'Недействительный или истекший токен': { en: 'Invalid or expired token', kk: 'Токен жарамсыз немесе мерзімі өткен' },
  'Аккаунт не найден или удалён': { en: 'Account not found or deleted', kk: 'Аккаунт табылмады немесе жойылған' },
  'Неверные данные входа': { en: 'Invalid sign-in credentials', kk: 'Кіру деректері қате' },
  'Требуется подпись Telegram initData': { en: 'Telegram initData signature is required', kk: 'Telegram initData қолтаңбасы қажет' },
  'Не удалось определить пользователя Telegram': { en: 'Could not identify Telegram user', kk: 'Telegram пайдаланушысын анықтау мүмкін болмады' },
  'Некорректные данные профиля': { en: 'Invalid profile data', kk: 'Профиль деректері дұрыс емес' },

  // Wishlist & Link preview
  'Укажите название подарка': { en: 'Enter gift title', kk: 'Сыйлық атауын енгізіңіз' },
  'Неверные данные позиции': { en: 'Invalid wishlist item data', kk: 'Тілек деректері дұрыс емес' },
  'Позиция вишлиста не найдена': { en: 'Wishlist item not found', kk: 'Тілек табылмады' },
  'Позиция не найдена': { en: 'Item not found', kk: 'Тармақ табылмады' },
  'Слишком длинный текст': { en: 'Text is too long', kk: 'Мәтін тым ұзын' },
  'Вставьте ссылку на товар': { en: 'Paste a product link', kk: 'Тауар сілтемесін қойыңыз' },
  'Эту ссылку открыть нельзя': { en: 'Cannot open this link', kk: 'Бұл сілтемені ашу мүмкін емес' },
  'Сайт не отдал данные о товаре — заполните вручную': {
    en: 'The website did not provide product details — please fill in manually',
    kk: 'Сайт тауар деректерін бермеді — қолмен толтырыңыз',
  },
  'Не получилось открыть страницу — заполните вручную': {
    en: 'Could not open the page — please fill in manually',
    kk: 'Бетті ашу мүмкін болмады — қолмен толтырыңыз',
  },

  // Groups & dates
  'Проверьте название, бюджет и даты группы': {
    en: 'Check group name, budget, and dates',
    kk: 'Топ атауын, бюджетін және күндерін тексеріңіз',
  },
  'Некорректные даты': { en: 'Invalid dates', kk: 'Күндер дұрыс емес' },
  'Дата жеребьёвки уже прошла': { en: 'Draw date is already in the past', kk: 'Жеребе күні өтіп кеткен' },
  'День вручения уже прошёл': { en: 'Gift day is already in the past', kk: 'Табыстау күні өтіп кеткен' },
  'День вручения не может быть раньше жеребьёвки': {
    en: 'Gift day cannot be earlier than the draw date',
    kk: 'Табыстау күні жеребеден бұрын болмайды',
  },
  'Группа с таким кодом не найдена': { en: 'Group with this code was not found', kk: 'Мұндай коды бар топ табылмады' },
  'Введите корректный код приглашения': { en: 'Enter a valid invite code', kk: 'Дұрыс шақыру кодын енгізіңіз' },
  'Жеребьёвка в этой группе уже проведена — вступление закрыто': {
    en: 'The draw in this group has already happened — joining is closed',
    kk: 'Бұл топта жеребе өтіп кеткен — кіру жабық',
  },
  'Вы не состоите в этой группе': { en: 'You are not a member of this group', kk: 'Сіз бұл топта жоқсыз' },
  'Нет доступа к группе': { en: 'No access to this group', kk: 'Топқа қолжетімділік жоқ' },
  'Группа не найдена': { en: 'Group not found', kk: 'Топ табылмады' },
  'Неверный список подарков': { en: 'Invalid wishlist selection', kk: 'Сыйлықтар тізімі дұрыс емес' },
  'Можно добавлять только свои подарки': { en: 'You can only add your own wishlist items', kk: 'Тек өз сыйлықтарыңызды қоса аласыз' },
  'Удалять участников может только организатор': { en: 'Only the organizer can remove participants', kk: 'Қатысушыларды тек ұйымдастырушы өшіре алады' },
  'Организатор не может удалить сам себя': { en: 'The organizer cannot remove themselves', kk: 'Ұйымдастырушы өзін өшіре алмайды' },
  'После жеребьёвки удалять участников нельзя': {
    en: 'Participants cannot be removed after the draw',
    kk: 'Жеребеден кейін қатысушыларды өшіруге болмайды',
  },
  'Участник не найден в группе': { en: 'Member not found in group', kk: 'Қатысушы топта табылмады' },
  'Удалить группу может только организатор': {
    en: 'Only the organizer can delete the group',
    kk: 'Топты тек ұйымдастырушы жоя алады',
  },
  'После жеребьёвки выйти из группы нельзя': {
    en: 'You cannot leave the group after the draw',
    kk: 'Жеребеден кейін топтан шығуға болмайды',
  },

  // Exclusions & draw
  'Только организатор может настраивать исключения': { en: 'Only the organizer can manage exclusions', kk: 'Ерекшеліктерді тек ұйымдастырушы баптай алады' },
  'Только организатор может удалять исключения': { en: 'Only the organizer can remove exclusions', kk: 'Ерекшеліктерді тек ұйымдастырушы өшіре алады' },
  'Нельзя менять исключения после жеребьёвки': { en: 'Exclusions cannot be changed after the draw', kk: 'Жеребеден кейін ерекшеліктерді өзгертуге болмайды' },
  'Выберите двух разных участников': { en: 'Pick two different participants', kk: 'Екі түрлі қатысушыны таңдаңыз' },
  'Оба участника должны состоять в группе': { en: 'Both participants must be members of the group', kk: 'Екі қатысушы да топта болуы керек' },
  'Такое исключение уже добавлено': { en: 'This exclusion has already been added', kk: 'Бұл ерекшелік бұрыннан қосылған' },
  'Только организатор может запустить жеребьёвку': { en: 'Only the organizer can run the draw', kk: 'Жеребені тек ұйымдастырушы бастай алады' },
  'Жеребьёвка в этой группе уже проведена': { en: 'The draw has already been completed in this group', kk: 'Бұл топта жеребе өтіп қойған' },
  'Для проведения жеребьёвки нужно минимум 3 участника.': {
    en: 'At least 3 participants are required for the draw.',
    kk: 'Жеребе өткізу үшін кемінде 3 қатысушы қажет.',
  },
  'Жеребьёвка невозможна с текущими исключениями: у одного из участников не осталось доступных получателей.': {
    en: 'Draw is impossible with current exclusions: one participant has no eligible recipients left.',
    kk: 'Ағымдағы ерекшеліктермен жеребе мүмкін емес: қатысушылардың біріне алушы қалмады.',
  },
  'Жеребьёвка невозможна с текущими исключениями: одному из участников никто не может подарить подарок.': {
    en: 'Draw is impossible with current exclusions: no one can give a gift to one of the participants.',
    kk: 'Ағымдағы ерекшеліктермен жеребе мүмкін емес: қатысушылардың біріне ешкім сыйлық сыйлай алмайды.',
  },
  'Жеребьёвка невозможна при выбранных исключениях: невозможно подобрать пары без конфликтов. Попробуйте убрать часть ограничений.': {
    en: 'Draw is impossible with selected exclusions: no conflict-free matching exists. Try removing some rules.',
    kk: 'Таңдалған ерекшеліктермен жеребе мүмкін емес: қақтығыссыз жұптар табылмады. Кей шектеулерді алып тастаңыз.',
  },
  'Жеребьёвка ещё не проведена': { en: 'The draw has not been run yet', kk: 'Жеребе әлі өткізілген жоқ' },
  'Назначение не найдено': { en: 'Assignment not found', kk: 'Тағайындау табылмады' },
  'Только организатор может отправлять напоминания': { en: 'Only the organizer can send reminders', kk: 'Ескертулерді тек ұйымдастырушы жібере алады' },
  'Отменить жеребьёвку может только организатор': { en: 'Only the organizer can cancel the draw', kk: 'Жеребені тек ұйымдастырушы болдырмай алады' },
  'Жеребьёвка ещё не проводилась': { en: 'The draw has not taken place yet', kk: 'Жеребе әлі өткізілген жоқ' },
  'После раскрытия пар отменить нельзя': { en: 'Cannot cancel after pairs are revealed', kk: 'Жұптар ашылғаннан кейін болдырмауға болмайды' },
  'Менять даты может только организатор': { en: 'Only the organizer can change dates', kk: 'Күндерді тек ұйымдастырушы өзгерте алады' },
  'Пары уже раскрыты — даты менять поздно': { en: 'Pairs are already revealed — too late to change dates', kk: 'Жұптар ашылып қойды — күндерді өзгерту кеш' },
  'Только организатор может открыть раскрытие пар': { en: 'Only the organizer can unlock reveal', kk: 'Жұптарды ашуды тек ұйымдастырушы қоса алады' },
  'Сначала нужно провести жеребьёвку': { en: 'Please run the draw first', kk: 'Алдымен жеребе өткізіңіз' },
  'Раскрыть пары можно только в день вручения подарков': {
    en: 'Pairs can only be revealed on gift day',
    kk: 'Жұптарды тек сыйлық табыстау күні ашуға болады',
  },
  'Раскрытие пар ещё не открыто организатором': {
    en: 'The reveal has not been unlocked by the organizer yet',
    kk: 'Жұптарды ашуды ұйымдастырушы әлі қосқан жоқ',
  },
  'Сначала угадайте своего Санту': { en: 'Guess your Secret Santa first', kk: 'Алдымен Құпия Аяз атаңызды табыңыз' },
  'Благодарность доступна после раскрытия пар': {
    en: 'Thank-you note is available after pairs are revealed',
    kk: 'Алғыс хаты жұптар ашылғаннан кейін қолжетімді',
  },
  'Напишите текст благодарности': { en: 'Write a thank-you message', kk: 'Алғыс мәтінін жазыңыз' },
  'Чат недоступен': { en: 'Chat is unavailable', kk: 'Чат қолжетімсіз' },
  'Введите сообщение': { en: 'Enter a message', kk: 'Хабарлама енгізіңіз' },

  // Corporate, Wrapped, Pools, Elf AI
  'Список приглашённых видит только организатор': { en: 'Only the organizer can view the invite list', kk: 'Шақырылғандар тізімін тек ұйымдастырушы көре алады' },
  'Импортировать участников может только организатор': { en: 'Only the organizer can import participants', kk: 'Қатысушыларды тек ұйымдастырушы импорттай алады' },
  'После жеребьёвки новых участников добавить нельзя': {
    en: 'Cannot add new participants after the draw',
    kk: 'Жеребеден кейін жаңа қатысушылар қосуға болмайды',
  },
  'Файл пустой или слишком большой': { en: 'File is empty or too large', kk: 'Файл бос немесе тым үлкен' },
  'Только организатор может менять список': { en: 'Only the organizer can edit the list', kk: 'Тізімді тек ұйымдастырушы өзгерте алады' },
  'Игра уже началась — факты менять нельзя': { en: 'The game has started — facts cannot be edited', kk: 'Ойын басталып кетті — фактілерді өзгертуге болмайды' },
  'Нужно три факта, до 200 символов каждый': { en: 'Provide three facts, up to 200 characters each', kk: 'Әрқайсысы 200 таңбаға дейін үш факт қажет' },
  'Письмо слишком длинное': { en: 'Letter is too long', kk: 'Хат тым ұзын' },
  'Письмо можно писать только между жеребьёвкой и раскрытием': {
    en: 'You can only write a letter between the draw and the reveal',
    kk: 'Хатты тек жеребе мен ашылу арасында жазуға болады',
  },
  'Угадывать Санту можно после раскрытия в день вручения': {
    en: 'You can guess your Santa after the reveal on gift day',
    kk: 'Аяз атаны сыйлық күні ашылғаннан кейін табуға болады',
  },
  'У вас нет Санты в этой группе': { en: 'You have no Secret Santa in this group', kk: 'Бұл топта сіздің Құпия Аяз атаңыз жоқ' },
  'Выберите подозреваемого': { en: 'Select a suspect', kk: 'Күдіктіні таңдаңыз' },
  'Вы уже узнали своего Санту': { en: 'You already discovered your Santa', kk: 'Сіз Аяз атаңызды тауып қойдыңыз' },
  'Такого участника нет в группе': { en: 'No such member in this group', kk: 'Мұндай қатысушы топта жоқ' },
  'Этого участника вы уже называли': { en: 'You already guessed this member', kk: 'Бұл қатысушыны бұрын таңдағансыз' },
  'Итоги откроются после того, как вы узнаете своего Санту': {
    en: 'Results will unlock once you discover your Santa',
    kk: 'Қорытынды Аяз атаңызды тапқаннан кейін ашылады',
  },
  'Укажите, на что собираем, и сумму': { en: 'Specify gift title and target amount', kk: 'Неге жинайтыныңызды және соманы көрсетіңіз' },
  'Получатель должен быть другим участником группы': {
    en: 'Recipient must be another member of the group',
    kk: 'Алушы топтың басқа қатысушысы болуы керек',
  },
  'Сбор не найден': { en: 'Pool not found', kk: 'Жинақ табылмады' },
  'Некорректная сумма': { en: 'Invalid amount', kk: 'Сома дұрыс емес' },
  'Удалить сбор может только тот, кто его создал': {
    en: 'Only the creator can delete this pool',
    kk: 'Жинақты тек оны құрған адам жоя алады',
  },
  'Elf AI пока не подключён: администратор не указал AI_API_KEY': {
    en: 'Elf AI is not configured yet (missing AI_API_KEY)',
    kk: 'Elf AI әзірге қосылмаған (AI_API_KEY көрсетілмеген)',
  },
  'Подсказки доступны после жеребьёвки': {
    en: 'Gift ideas are available after the draw',
    kk: 'Сыйлық идеялары жеребеден кейін қолжетімді болады',
  },
  'Эльф сейчас занят, попробуйте чуть позже': {
    en: 'The Elf is busy right now, please try again shortly',
    kk: 'Эльф қазір бос емес, сәл кейінірек көріңіз',
  },
  'Эльф ответил что-то непонятное, попробуйте ещё раз': {
    en: 'The Elf gave an unclear answer, please try again',
    kk: 'Эльф түсініксіз жауап берді, қайталап көріңіз',
  },
  'Не удалось связаться с Elf AI': { en: 'Could not reach Elf AI', kk: 'Elf AI-мен байланысу мүмкін болмады' },
};

export function localizeError(message: string, lang: Lang): string {
  if (lang === 'ru' || !message) return message;
  const direct = ERROR_DICT[message];
  if (direct) return direct[lang];

  if (message.startsWith('Ошибка проверки Telegram: ')) {
    const reason = message.slice('Ошибка проверки Telegram: '.length);
    return lang === 'en' ? `Telegram verification failed: ${reason}` : `Telegram тексеру қатесі: ${reason}`;
  }

  return message;
}
