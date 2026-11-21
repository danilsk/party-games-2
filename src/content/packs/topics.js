// Preset topic library (id, emoji, English/Russian/Spanish display names). `langs` limits a topic to those deck languages.
export const TOPIC_PRESETS = [
  { id: 'mixed', emoji: '🎲', en: 'Mixed', ru: 'Микс', es: 'Mezcla' },
  { id: 'animals', emoji: '🐘', en: 'Animals', ru: 'Животные', es: 'Animales' },
  { id: 'food-drink', emoji: '🍕', en: 'Food & Drink', ru: 'Еда и напитки', es: 'Comida y bebida' },
  { id: 'movies', emoji: '🎬', en: 'Movies', ru: 'Фильмы', es: 'Películas' },
  { id: 'tv-shows', emoji: '📺', en: 'TV Shows', ru: 'Сериалы', es: 'Series' },
  { id: 'characters', emoji: '🦸', en: 'Characters', ru: 'Персонажи', es: 'Personajes' },
  { id: 'celebrities', emoji: '🌟', en: 'Celebrities', ru: 'Знаменитости', es: 'Famosos' },
  { id: 'music', emoji: '🎵', en: 'Music & Bands', ru: 'Музыка и группы', es: 'Música y bandas' },
  { id: 'countries-cities', emoji: '🗺️', en: 'Countries & Cities', ru: 'Страны и города', es: 'Países y ciudades' },
  { id: 'household-objects', emoji: '🪑', en: 'Household Objects', ru: 'Предметы быта', es: 'Objetos de la casa' },
  { id: 'professions', emoji: '👷', en: 'Professions', ru: 'Профессии', es: 'Profesiones' },
  { id: 'sports', emoji: '⚽', en: 'Sports', ru: 'Спорт', es: 'Deportes' },
  { id: 'brands-logos', emoji: '🏷️', en: 'Brands & Logos', ru: 'Бренды и логотипы', es: 'Marcas y logos' },
  { id: 'actions', emoji: '🏃', en: 'Actions', ru: 'Действия', es: 'Acciones' },
  { id: 'cartoons', emoji: '📼', en: 'Cartoons', ru: 'Мультфильмы', es: 'Caricaturas' },
  { id: 'fairy-tales', emoji: '🧚', en: 'Fairy Tales', ru: 'Сказки', es: 'Cuentos de hadas' },
  { id: 'books', emoji: '📚', en: 'Books', ru: 'Книги', es: 'Libros' },
  { id: 'mythology', emoji: '🐉', en: 'Myths, Monsters & Magic', ru: 'Мифы, монстры и магия', es: 'Mitos, monstruos y magia' },
  { id: 'songs', emoji: '🎤', en: 'Songs', ru: 'Песни', es: 'Canciones' },
  { id: 'internet-culture', emoji: '📱', en: 'Internet & Social Media', ru: 'Интернет и соцсети', es: 'Internet y redes sociales' },
  { id: 'landmarks', emoji: '🗽', en: 'Landmarks', ru: 'Достопримечательности', es: 'Lugares famosos' },
  { id: 'travel', emoji: '✈️', en: 'Travel & Vacation', ru: 'Путешествия и отпуск', es: 'Viajes y vacaciones' },
  { id: 'history', emoji: '🏛️', en: 'History & Famous People', ru: 'История и великие люди', es: 'Historia y personajes célebres' },
  { id: 'science', emoji: '🔬', en: 'Science & Space', ru: 'Наука и космос', es: 'Ciencia y espacio' },
  { id: 'technology', emoji: '💻', en: 'Technology & Inventions', ru: 'Технологии и изобретения', es: 'Tecnología e inventos' },
  { id: 'nature-weather', emoji: '🌦️', en: 'Nature & Weather', ru: 'Природа и погода', es: 'Naturaleza y clima' },
  { id: 'vehicles', emoji: '🚗', en: 'Vehicles & Transport', ru: 'Транспорт', es: 'Transporte' },
  { id: 'around-town', emoji: '🏙️', en: 'Around Town', ru: 'В городе', es: 'Por la ciudad' },
  { id: 'desserts', emoji: '🍰', en: 'Desserts & Sweets', ru: 'Десерты и сладости', es: 'Postres y dulces' },
  { id: 'clothing', emoji: '👕', en: 'Clothing & Fashion', ru: 'Одежда и мода', es: 'Ropa y moda' },
  { id: 'body-health', emoji: '🫀', en: 'Body & Health', ru: 'Тело и здоровье', es: 'Cuerpo y salud' },
  { id: 'school-subjects', emoji: '✏️', en: 'School & Office', ru: 'Школа и офис', es: 'Escuela y oficina' },
  { id: 'business-money', emoji: '💰', en: 'Money & Shopping', ru: 'Деньги и покупки', es: 'Dinero y compras' },
  { id: 'hobbies', emoji: '🧶', en: 'Hobbies', ru: 'Хобби', es: 'Pasatiempos' },
  { id: 'toys-games', emoji: '🧸', en: "Toys & Kids' Games", ru: 'Игрушки и детские игры', es: 'Juguetes y juegos infantiles' },
  { id: 'holidays', emoji: '🎉', en: 'Holidays', ru: 'Праздники', es: 'Fiestas y celebraciones' },
  { id: 'party-drinks', emoji: '🍸', en: 'Parties & Drinks', ru: 'Вечеринки и напитки', es: 'Fiestas y bebidas' },
  { id: 'crime-detective', emoji: '🕵️', en: 'Crime & Detective', ru: 'Детективы и преступления', es: 'Crimen y detectives' },
  { id: 'emotions', emoji: '😊', en: 'Emotions', ru: 'Эмоции', es: 'Emociones' },
  { id: 'idioms', emoji: '💬', en: 'Idioms & Sayings', ru: 'Идиомы и поговорки', es: 'Dichos y refranes' },
  { id: 'mexico', emoji: '🇲🇽', en: 'Mexico', ru: 'Мексика', es: 'México' },
  { id: 'ukraine', emoji: '🇺🇦', en: 'Ukraine', ru: 'Украина', es: 'Ucrania' },
  { id: 'georgia', emoji: '🇬🇪', en: 'Georgia', ru: 'Грузия', es: 'Georgia' },
  { id: 'russian-culture', emoji: '🪆', en: 'Russian Culture', ru: 'Русская культура', es: 'Cultura rusa' },
  { id: 'video-games', emoji: '🎮', en: 'Video Games', ru: 'Видеоигры', es: 'Videojuegos' },
  { id: 'art', emoji: '🎨', en: 'Art & Theatre', ru: 'Искусство и театр', es: 'Arte y teatro' },
  { id: 'retro-90s', emoji: '⏪', en: '90s Nostalgia', ru: 'Ностальгия по 90-м', es: 'Nostalgia de los 90', langs: ['en'] },
  { id: 'fast-food', emoji: '🍔', en: 'Fast Food & Snacks', ru: 'Фастфуд и снеки', es: 'Comida rápida y botanas', langs: ['en'] },
  { id: 'sitcoms', emoji: '😂', en: 'Sitcoms', ru: 'Ситкомы', es: 'Comedias de situación', langs: ['en'] },
]

export const TOPIC_BY_ID = Object.fromEntries(TOPIC_PRESETS.map(t => [t.id, t]))

export const topicName = (t, lang) => t[lang] || t.en

/** Whether a preset can be played in a deck language (null for languages without a deck). */
export const topicAvailable = (t, lang) => !t.langs || t.langs.includes(lang)

/** Removed or merged topic ids and where a saved setting for them now points. */
export const MOVED_TOPICS = {
  'ocean-life': 'animals', dinosaurs: 'animals', insects: 'animals',
  superheroes: 'characters', disney: 'cartoons', horror: 'mythology', space: 'science',
  'fashion-beauty': 'clothing', 'plants-flowers': 'nature-weather', winter: 'nature-weather',
  'beach-summer': 'travel', camping: 'travel', instruments: 'music', fitness: 'sports',
  tools: 'household-objects', 'kitchen-cooking': 'food-drink', 'board-games': 'toys-games',
  weddings: 'holidays', medicine: 'body-health', 'office-life': 'school-subjects', 'dance-theatre': 'art',
}

/** The preset id to play for a saved topic id in a deck language: moved ids follow their new home, unknown ones fall back to mixed. */
export function resolveTopic(id, lang) {
  const t = TOPIC_BY_ID[MOVED_TOPICS[id] || id]
  return t && topicAvailable(t, lang) ? t.id : 'mixed'
}
