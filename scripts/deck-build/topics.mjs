export const CAPS = {
  big: [100, 100, 60],
  normal: [60, 60, 40],
  small: [30, 30, 20],
  anything: [500, 500, 300],
}

export const ANYTHING = {
  id: 'anything',
  tier: 'anything',
  name: 'Anything',
  scope: 'anything at all from everyday life and general knowledge — no single topic',
}

export const ANYTHING_AREAS = [
  'home and household things', 'food and drink', 'animals', 'nature and weather', 'jobs and workplaces',
  'sports and games', 'places, countries and travel', 'famous people', 'famous fictional characters',
  'movies, TV and music', 'the body and health', 'feelings and behaviour', 'actions and activities',
  'technology and gadgets', 'transport', 'school and learning', 'holidays and celebrations',
  'clothes and style', 'history and legends', 'science and space', 'money and shopping',
  'city life and buildings', 'childhood and toys', 'family and relationships', 'the internet and phones',
]

const t = (id, tier, name, scope, langs, place) => ({ id, tier, name, scope, ...(langs && { langs }), ...(place && { place }) })

export const TOPICS = [
  t('animals', 'big', 'Animals', 'animals of every kind: pets, farm and wild animals, birds, fish and sea creatures, insects'),
  t('food-drink', 'big', 'Food & Drink', 'dishes, ingredients, fruit and vegetables, snacks, drinks, well-known national dishes'),
  t('movies', 'big', 'Movies', 'famous movie titles and film franchises, plus a few well-known movie-world words'),
  t('tv-shows', 'big', 'TV Shows', 'famous TV series and shows of every kind (drama, comedy, reality, game shows), plus a few TV-world words'),
  t('characters', 'big', 'Characters', 'famous fictional characters from movies, TV, cartoons, books, comics, games and ads, including superheroes and villains'),
  t('celebrities', 'big', 'Celebrities', 'famous people of today and the recent past: actors, singers, athletes, TV hosts, business people, internet stars — no politicians'),
  t('music', 'big', 'Music & Bands', 'famous singers and bands, music genres, musical instruments and music-world words'),
  t('countries-cities', 'big', 'Countries & Cities', 'countries and cities of the world'),
  t('household-objects', 'big', 'Household Objects', 'things found at home: furniture, appliances, kitchen things, tools, bathroom and cleaning things'),
  t('professions', 'big', 'Professions', 'jobs and professions'),
  t('sports', 'big', 'Sports', 'sports, sports gear, famous sports events and words, gym and fitness'),
  t('brands-logos', 'big', 'Brands & Logos', 'famous brands and companies people know from everyday life'),
  t('actions', 'big', 'Actions', 'actions and activities people do, as a verb or a short verb phrase'),

  t('cartoons', 'normal', 'Cartoons', 'animated films and cartoon series, including Disney and Pixar — no anime'),
  t('fairy-tales', 'normal', 'Fairy Tales', 'fairy tales and folk tales, their famous characters and magic objects'),
  t('books', 'normal', 'Books', 'famous books and writers, mostly titles and authors'),
  t('mythology', 'normal', 'Myths, Monsters & Magic', 'gods and heroes of myths, legendary creatures, classic monsters and horror figures, witches, wizards and magic things'),
  t('songs', 'normal', 'Songs', 'famous songs this audience recognises at once — songs people could hum or sing a line of'),
  t('internet-culture', 'normal', 'Internet & Social Media', 'apps, websites, social media and everyday internet words — no short-lived memes or trends'),
  t('landmarks', 'normal', 'Landmarks', 'famous landmarks and sights of the world: buildings, monuments, natural wonders'),
  t('travel', 'normal', 'Travel & Vacation', 'travel and holidays: airports and stations, luggage, hotels, sightseeing, beach and summer holiday things'),
  t('history', 'normal', 'History & Famous People', 'famous historical figures, eras, events and inventions of the past — no living politicians, no atrocities'),
  t('science', 'normal', 'Science & Space', 'school-level science, famous scientists and discoveries, planets, stars and space travel'),
  t('technology', 'normal', 'Technology & Inventions', 'gadgets, devices, computers, everyday tech and famous inventions'),
  t('nature-weather', 'normal', 'Nature & Weather', 'landscapes, weather, seasons (including winter), plants, flowers and trees'),
  t('vehicles', 'normal', 'Vehicles & Transport', 'kinds of vehicles, car parts, roads and traffic'),
  t('around-town', 'normal', 'Around Town', 'places, shops, buildings and services in a town, and things you see on the street'),
  t('desserts', 'normal', 'Desserts & Sweets', 'cakes, pastries, candy, ice cream and other sweet treats'),
  t('clothing', 'normal', 'Clothing & Fashion', 'clothes, shoes, accessories, jewellery, hairstyles, makeup and beauty'),
  t('body-health', 'normal', 'Body & Health', 'body parts, illnesses, medicine, doctors and healthy habits'),
  t('school-subjects', 'normal', 'School & Office', 'school subjects and school life, office and work life'),
  t('business-money', 'normal', 'Money & Shopping', 'money, banking, shops and shopping, prices and everyday business words'),
  t('hobbies', 'normal', 'Hobbies', 'hobbies and pastimes'),
  t('toys-games', 'normal', "Toys & Kids' Games", "children's toys, playground games, board and card games, party games"),
  t('holidays', 'normal', 'Holidays', 'holidays, celebrations and traditions, birthdays and weddings'),
  t('party-drinks', 'normal', 'Parties & Drinks', 'party things, cocktails and drinks, bars and nightlife'),
  t('crime-detective', 'normal', 'Crime & Detective', 'famous detectives, police and courts, crime-story words and kinds of crime — light, never gruesome'),
  t('emotions', 'normal', 'Emotions', 'emotions, feelings and moods'),
  t('idioms', 'normal', 'Idioms & Sayings', 'well-known idioms, fixed expressions and proverbs native to this language — never translated from English'),
  t('mexico', 'normal', 'Mexico', 'Mexico: famous Mexican food, drinks, places, people, traditions and symbols', null, 'Mexico'),
  t('ukraine', 'normal', 'Ukraine', 'Ukraine: famous Ukrainian food, places, people, traditions and symbols — no war or politics', null, 'Ukraine'),
  t('georgia', 'normal', 'Georgia', 'Georgia, the country in the Caucasus (not the US state): famous Georgian food, drinks, places, people, traditions and symbols — no war or politics', null, 'Georgia'),
  t('russian-culture', 'normal', 'Russian Culture', 'Russian culture: famous Russian food, places, writers, films, songs, traditions and symbols — no politics', null, 'Russia'),

  t('video-games', 'small', 'Video Games', 'the most famous video games, game characters, consoles and gaming words'),
  t('art', 'small', 'Art & Theatre', 'famous paintings and artists, art supplies and styles, theatre, ballet, opera and dance'),

  t('retro-90s', 'normal', '90s Nostalgia', 'things from the 1990s everyone remembers: toys, gadgets, shows, music, fashion and fads', ['en']),
  t('fast-food', 'normal', 'Fast Food & Snacks', 'fast-food items and chains, snacks and junk food', ['en']),
  t('sitcoms', 'normal', 'Sitcoms', 'famous TV sitcoms, their characters and catchphrases', ['en']),
]
