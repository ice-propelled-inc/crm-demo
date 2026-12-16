/* Russian names for the labels that come with the business seed files (agent-config.json).
 * Used only for interface chrome (column titles, intake labels, statuses). Unknown values stay as they are. */
export const dataRu: Record<string, string> = {
  // labels.*
  Clinic: 'Клиника', Business: 'Бизнес', Restaurant: 'Ресторан', Puppies: 'Щенки', Catalog: 'Каталог',
  Doctor: 'Врач', Doctors: 'Врачи', Mechanic: 'Механик', Mechanics: 'Механики',
  Technician: 'Мастер', Technicians: 'Мастера',
  'Courier / table': 'Курьер / стол', 'Couriers, pickup counter and tables': 'Курьеры, выдача и столы',
  Patient: 'Пациент', Customer: 'Клиент', Guest: 'Гость',
  Appointment: 'Запись', Appointments: 'Записи', 'Service appointment': 'Запись в сервис', 'Service appointments': 'Записи в сервис',
  Job: 'Заявка', Jobs: 'Заявки', Order: 'Заказ', 'Orders and reservations': 'Заказы и брони',
  Administrator: 'Администратор', Manager: 'Менеджер', Dispatcher: 'Диспетчер', 'Mike (owner)': 'Майк (владелец)',
  'The clinic is closed on this day.': 'В этот день клиника не работает.',
  'The restaurant is closed on this day.': 'В этот день ресторан не работает.',
  'The shop is closed on this day.': 'В этот день сервис не работает.',
  'No scheduled jobs on this day. The emergency line is open 24/7.': 'Плановых заявок в этот день нет. Аварийная линия работает круглосуточно.',
  'No scheduled jobs on this day. Emergency lockouts are served 24/7.': 'Плановых заявок в этот день нет. Аварийные вскрытия — круглосуточно.',

  // appointment statuses
  Draft: 'Черновик', Filled: 'Заполнена', Confirmed: 'Подтверждён', Scheduled: 'Запланирована', Booked: 'Записан',
  Completed: 'Завершена', Done: 'Выполнена', Cancelled: 'Отменена', Missed: 'Неявка', 'No-show': 'Неявка', 'No access': 'Нет доступа',

  // task types and statuses
  Callback: 'Перезвонить', 'Urgent callback': 'Срочно перезвонить', 'Coverage check': 'Проверка страховки',
  Pending: 'Ожидает', Acknowledged: 'В работе', Resolved: 'Решена', Declined: 'Отклонена',

  // availability
  Available: 'На месте', Busy: 'Занят', Offline: 'Не в сети',

  // intake fields
  'Access and parking': 'Доступ и парковка', 'Address and postal code': 'Адрес и индекс', 'Allergies and notes': 'Аллергии и заметки',
  'Appointment time': 'Время записи', 'Arrival time': 'Время прибытия', Complaint: 'Жалоба', 'Customer name': 'Имя клиента',
  'Date and time': 'Дата и время', 'Delivery address': 'Адрес доставки', 'Guest name': 'Имя гостя',
  'Insurance company': 'Страховая компания', 'Insurance member ID': 'Номер полиса', 'Insurance type': 'Тип страховки',
  'Mileage (km)': 'Пробег (км)', 'New or returning patient': 'Новый или постоянный пациент', 'Number of guests': 'Число гостей',
  'Order items': 'Состав заказа', 'Order type': 'Тип заказа', 'Patient name': 'Имя пациента', Payment: 'Оплата', Phone: 'Телефон',
  'Problem description': 'Описание проблемы', 'Problem or request': 'Проблема или запрос', 'Proof of ownership': 'Подтверждение владения',
  'Property type': 'Тип объекта', Service: 'Услуга', 'Vehicle (make, model, year)': 'Автомобиль (марка, модель, год)',
  'Waits or drops off': 'Ждёт или оставляет',

  // funnel stages
  'Address check': 'Проверка адреса', 'Address, guests, allergies': 'Адрес, гости, аллергии', Closing: 'Завершение',
  Confirmation: 'Подтверждение', 'Customer and ownership': 'Клиент и владение', 'Customer details': 'Данные клиента',
  'Find existing appointment': 'Поиск записи', Greeting: 'Приветствие', 'Guest details': 'Данные гостя',
  'Handoff to Mike': 'Передача Майку', 'Handoff to administrator': 'Передача администратору', 'Handoff to dispatcher': 'Передача диспетчеру',
  'Handoff to manager': 'Передача менеджеру', Intent: 'Цель обращения', 'Patient details': 'Данные пациента', Problem: 'Проблема',
  'Service and complaint': 'Услуга и жалоба', 'Slot selection': 'Выбор времени', Time: 'Время', Vehicle: 'Автомобиль',

  // field values
  New: 'Новый', Returning: 'Постоянный', None: 'Нет', 'Private plan': 'Частная страховка',
  Waits: 'Ждёт на месте', 'Drops off': 'Оставляет авто',
};
