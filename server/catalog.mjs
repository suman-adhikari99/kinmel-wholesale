const staple = (category, families) => families.map(([name, brands, aliases = '', sizes, price, note]) => ({
  category, name, brands: brands.split('|'), aliases: aliases.split('|').filter(Boolean), sizes, price, note
}));

const families = [
  ...staple('Rice & Grains', [
    ['Pure Basmati Rice', 'Tilda|India Gate|Daawat|Kohinoor|Lal Qilla|Fortune', 'chamal|basmati|bhat', '1 kg|2 kg|5 kg|10 kg|20 kg', 530],
    ['Aged Extra Long Basmati Rice', 'India Gate|Daawat|Lal Qilla|Kohinoor|Royal', 'chamal|bhat|sella rice', '1 kg|2 kg|5 kg|10 kg|20 kg', 545],
    ['Golden Sella Basmati Rice', 'India Gate|Daawat|Lal Qilla|Kohinoor|Royal', 'parboiled rice|sela|chamal', '1 kg|2 kg|5 kg|10 kg|20 kg', 530],
    ['Sona Masoori Rice', 'Daawat|India Gate|24 Mantra|Elite|Fortune', 'sona masuri|sona masoori|chamal', '1 kg|2 kg|5 kg|10 kg|20 kg', 390],
    ['Jeera Samba Rice', 'Anil|Elite|Double Horse|Aachi', 'seeraga samba|jeera rice', '1 kg|2 kg|5 kg|10 kg|20 kg', 460],
    ['Idli Rice', 'Anil|Double Horse|Elite|Aachi', 'idly rice|boiled rice|chamal', '1 kg|2 kg|5 kg|10 kg|20 kg', 365],
    ['Ponni Boiled Rice', 'Anil|Double Horse|Elite|Aachi', 'ponni|parboiled rice', '1 kg|2 kg|5 kg|10 kg|20 kg', 365],
    ['Red Matta Rice', 'Double Horse|Elite|Nirapara|Eastern', 'kerala rice|rose matta|palakkadan', '1 kg|2 kg|5 kg|10 kg|20 kg', 425],
    ['Flattened Rice', 'TRS|Heera|Natco|Patanjali|Organic Tattva', 'chiura|chura|poha|beaten rice|aval', '250 g|500 g|1 kg|2 kg|5 kg', 420],
    ['Puffed Rice', 'Haldiram’s|GRB|Heera|Natco', 'murmura|muri|bhuja|lai', '200 g|400 g|500 g|1 kg', 440],
    ['Pearl Millet', 'TRS|Heera|24 Mantra|Organic Tattva', 'bajra|sajje|millet', '500 g|1 kg|2 kg|5 kg', 480],
    ['Finger Millet', 'TRS|Heera|24 Mantra|Organic Tattva', 'kodo|ragi|nachni|mandua', '500 g|1 kg|2 kg|5 kg', 480],
    ['Semolina', 'TRS|Heera|Aashirvaad|Elite|Anil', 'suji|sooji|rava|ravo', '500 g|1 kg|2 kg|5 kg', 390],
    ['Cracked Wheat', 'TRS|Heera|Aashirvaad|Patanjali', 'dalia|daliya|bulgur|fada', '500 g|1 kg|2 kg|5 kg', 380],
    ['Buckwheat Groats', '24 Mantra|Organic Tattva|Heera|Patanjali', 'phapar|kuttu', '500 g|1 kg|2 kg|5 kg', 930]
  ]),
  ...staple('Lentils & Pulses', [
    ['Toor Dal', 'TRS|Heera|Natco|Tata Sampann|24 Mantra|Organic Tattva|Patanjali', 'tur dal|tuvar dal|arhar dhal|pigeon pea|rahar dal', '500 g|1 kg|2 kg|5 kg|10 kg', 595],
    ['Masoor Dal', 'TRS|Heera|Natco|Tata Sampann|24 Mantra|Organic Tattva|Patanjali', 'red lentils|masur dhal|musuro dal', '500 g|1 kg|2 kg|5 kg|10 kg', 485],
    ['Whole Brown Masoor', 'TRS|Heera|Natco|24 Mantra|Organic Tattva', 'whole lentil|sabut masoor|kalo masuro', '500 g|1 kg|2 kg|5 kg|10 kg', 489],
    ['Moong Dal Yellow', 'TRS|Heera|Natco|Tata Sampann|24 Mantra|Organic Tattva', 'mung dhal|split mung|moong dhuli', '500 g|1 kg|2 kg|5 kg|10 kg', 560],
    ['Whole Green Moong', 'TRS|Heera|Natco|Tata Sampann|24 Mantra|Organic Tattva', 'hari moong|mung beans|green gram', '500 g|1 kg|2 kg|5 kg|10 kg', 499],
    ['Chana Dal', 'TRS|Heera|Natco|Tata Sampann|24 Mantra|Organic Tattva', 'bengal gram|split chickpeas|chana dhal', '500 g|1 kg|2 kg|5 kg|10 kg', 455],
    ['Urad Dal White', 'TRS|Heera|Natco|Tata Sampann|24 Mantra|Organic Tattva', 'urad dhuli|udad|split black gram|mash dal', '500 g|1 kg|2 kg|5 kg|10 kg', 555],
    ['Whole Black Urad', 'TRS|Heera|Natco|24 Mantra|Organic Tattva', 'kalo dal|kalo maas|black gram|mah dal', '500 g|1 kg|2 kg|5 kg|10 kg', 555],
    ['Kabuli Chana', 'TRS|Heera|Natco|Tata Sampann|24 Mantra', 'chickpeas|garbanzo beans|chole|safed chana', '500 g|1 kg|2 kg|5 kg|10 kg', 495],
    ['Kala Chana', 'TRS|Heera|Natco|Tata Sampann|24 Mantra', 'black chickpeas|desi chana|brown chickpeas', '500 g|1 kg|2 kg|5 kg|10 kg', 465],
    ['Red Kidney Beans', 'TRS|Heera|Natco|Tata Sampann|24 Mantra', 'rajma|red rajma|simi', '500 g|1 kg|2 kg|5 kg|10 kg', 485],
    ['Black Eye Beans', 'TRS|Heera|Natco|24 Mantra|Organic Tattva', 'lobia|raungi|cowpeas|bodi', '500 g|1 kg|2 kg|5 kg', 495],
    ['Green Dried Peas', 'TRS|Heera|Natco|24 Mantra|Organic Tattva', 'hara matar|matar|dried green peas', '500 g|1 kg|2 kg|5 kg', 399],
    ['White Dried Peas', 'TRS|Heera|Natco|24 Mantra|Organic Tattva', 'safed vatana|ragda|white matar', '500 g|1 kg|2 kg|5 kg', 390],
    ['Mixed Dal', 'TRS|Heera|Tata Sampann|24 Mantra|Organic Tattva', 'panchmel dal|mixed lentil|kwati', '500 g|1 kg|2 kg|5 kg', 555]
  ]),
  ...staple('Spices & Masala', [
    ['Garam Masala', 'Everest|MDH|Shan|National|Badshah|Catch', 'garam spice blend|masala', '50 g|100 g|200 g|500 g', 3250],
    ['Kashmiri Chilli Powder', 'Everest|MDH|TRS|Heera|Catch|Aachi', 'lal mirch|kashmiri mirch|chili powder', '50 g|100 g|200 g|500 g|1 kg', 3600],
    ['Turmeric Powder', 'Everest|MDH|TRS|Heera|Catch|Aachi', 'haldi|besar|yellow turmeric', '50 g|100 g|200 g|500 g|1 kg', 2200],
    ['Cumin Seeds', 'TRS|Heera|Natco|Catch|Aachi|Eastern', 'jeera|zeera|jira|whole cumin', '50 g|100 g|200 g|500 g|1 kg', 3490],
    ['Cumin Powder', 'TRS|Heera|Natco|Catch|Aachi|Eastern', 'jeera powder|ground cumin', '50 g|100 g|200 g|500 g|1 kg', 3650],
    ['Coriander Powder', 'TRS|Heera|Everest|MDH|Aachi|Eastern', 'dhaniya|dhania|ground coriander', '50 g|100 g|200 g|500 g|1 kg', 2070],
    ['Coriander Seeds', 'TRS|Heera|Natco|Catch|Aachi|Eastern', 'sabut dhania|dhania seeds', '50 g|100 g|200 g|500 g|1 kg', 1950],
    ['Mustard Seeds', 'TRS|Heera|Natco|Catch|Aachi|Eastern', 'rai|sarson|tori', '50 g|100 g|200 g|500 g|1 kg', 1640],
    ['Fenugreek Seeds', 'TRS|Heera|Natco|Catch|Aachi|Eastern', 'methi dana|methi seeds', '50 g|100 g|200 g|500 g|1 kg', 1750],
    ['Dried Fenugreek Leaves', 'TRS|Heera|Everest|MDH|Natco', 'kasuri methi|kasoori methi|methi patta', '25 g|50 g|100 g|200 g|500 g', 3120],
    ['Green Cardamom Pods', 'TRS|Heera|Natco|Catch|Aachi|Eastern', 'elaichi|alainchi|cardamon', '25 g|50 g|100 g|200 g|500 g', 12800],
    ['Black Cardamom Pods', 'TRS|Heera|Natco|Catch|Aachi|Eastern', 'badi elaichi|thulo alainchi', '25 g|50 g|100 g|200 g|500 g', 9850],
    ['Cloves', 'TRS|Heera|Natco|Catch|Aachi|Eastern', 'laung|lwang|lavang', '25 g|50 g|100 g|200 g|500 g', 8450],
    ['Cinnamon Sticks', 'TRS|Heera|Natco|Catch|Aachi|Eastern', 'dalchini|dalcheeni|cinnamon bark', '25 g|50 g|100 g|200 g|500 g', 4820],
    ['Sichuan Pepper', 'Timur|Himalayan Delights|Heera', 'timur|timbur|nepali sichuan', '25 g|50 g|100 g|200 g|500 g', 13200],
    ['Biryani Masala', 'Everest|MDH|Shan|National|Badshah|Catch', 'biriyani mix|biryani spice', '50 g|100 g|200 g|500 g', 3200],
    ['Chana Masala', 'Everest|MDH|Shan|National|Badshah|Catch', 'chole masala|channa spice', '50 g|100 g|200 g|500 g', 3030],
    ['Chaat Masala', 'Everest|MDH|Shan|National|Badshah|Catch', 'chat masala|chaat seasoning', '50 g|100 g|200 g|500 g', 3010],
    ['Meat Masala', 'Everest|MDH|Shan|National|Badshah|Catch', 'mutton masala|meat seasoning', '50 g|100 g|200 g|500 g', 3050],
    ['Kitchen King Masala', 'Everest|MDH|Shan|Badshah|Catch', 'vegetable masala|sabzi masala', '50 g|100 g|200 g|500 g', 2990],
    ['Hing Powder', 'L.G.|Everest|MDH|Catch|TRS', 'asafoetida|asafetida|heeng', '25 g|50 g|100 g|200 g|500 g', 7990]
  ]),
  ...staple('Flour & Atta', [
    ['Whole Wheat Atta', 'Aashirvaad|Pillsbury|Fortune|Patanjali|Sujata|24 Mantra', 'wheat flour|gehun atta|roti atta|chakki atta', '1 kg|2 kg|5 kg|10 kg|20 kg', 310],
    ['Multigrain Atta', 'Aashirvaad|Pillsbury|Fortune|Patanjali|Sujata', 'multigrain flour|six grain atta', '1 kg|2 kg|5 kg|10 kg', 380],
    ['Gram Flour', 'TRS|Heera|Natco|Fortune|Tata Sampann|Patanjali', 'besan|chickpea flour|chana flour', '500 g|1 kg|2 kg|5 kg|10 kg', 499],
    ['Rice Flour', 'TRS|Heera|Aachi|Double Horse|Elite|Anil', 'chawal atta|chamal pitho|arisi maavu', '500 g|1 kg|2 kg|5 kg', 419],
    ['Finger Millet Flour', 'TRS|Heera|Aachi|Double Horse|Elite|Anil', 'ragi flour|kodo atta|kodo ko pitho', '500 g|1 kg|2 kg|5 kg', 495],
    ['Pearl Millet Flour', 'TRS|Heera|Natco|Patanjali|24 Mantra', 'bajra atta|bajri flour|sajje flour', '500 g|1 kg|2 kg|5 kg', 499],
    ['Maize Flour', 'TRS|Heera|Natco|Patanjali|24 Mantra', 'makki atta|makai ko pitho|corn flour', '500 g|1 kg|2 kg|5 kg', 419],
    ['Sorghum Flour', 'TRS|Heera|Natco|Patanjali|24 Mantra', 'jowar atta|jola flour', '500 g|1 kg|2 kg|5 kg', 495],
    ['Refined Wheat Flour', 'TRS|Heera|Pillsbury|Fortune|Elite', 'maida|plain flour|white flour', '500 g|1 kg|2 kg|5 kg|10 kg', 320],
    ['Roasted Gram Flour', 'TRS|Heera|Patanjali|Organic Tattva', 'sattu|chana sattu', '500 g|1 kg|2 kg|5 kg', 640],
    ['Buckwheat Flour', 'TRS|Heera|Patanjali|Organic Tattva', 'phapar ko pitho|kuttu atta', '500 g|1 kg|2 kg|5 kg', 790]
  ]),
  ...staple('Noodles & Snacks', [
    ['Chicken Instant Noodles', 'Wai Wai|Maggi|Indomie|Koka|Yum Yum', 'chicken noodles|chau chau|chaumin', '70 g|75 g|80 g|100 g', 1490, false],
    ['Vegetable Instant Noodles', 'Wai Wai|Maggi|Indomie|Koka|Yum Yum', 'veg noodles|chau chau|vegetable noodles', '70 g|75 g|80 g|100 g', 1490, false],
    ['Masala Instant Noodles', 'Maggi|Wai Wai|Top Ramen|Yippee!|Patanjali', 'masala noodle|chau chau|two minute noodles', '70 g|75 g|140 g|280 g', 1610, false],
    ['Hot & Spicy Instant Noodles', 'Wai Wai|Indomie|Koka|Yum Yum|2PM', 'spicy noodles|piro chau chau|ramen', '70 g|80 g|100 g|140 g', 1840, false],
    ['Aloo Bhujia', 'Haldiram’s|Bikaji|Balaji|Bikano|Chheda’s', 'potato bhujia|aloo sev|namkeen', '150 g|200 g|400 g|1 kg', 2590, true],
    ['Moong Dal Namkeen', 'Haldiram’s|Bikaji|Balaji|Bikano|Chheda’s', 'mung dal snack|fried gram|namkeen', '150 g|200 g|400 g|1 kg', 2550, true],
    ['Punjabi Tadka Mix', 'Haldiram’s|Bikaji|Balaji|Bikano', 'tadka mix|namkeen|punjabi mixture', '150 g|200 g|400 g|1 kg', 2590, true],
    ['Bombay Mix', 'Haldiram’s|Bikaji|Balaji|Bikano|Chheda’s', 'chaat mix|bombay mixture|namkeen', '150 g|200 g|400 g|1 kg', 2590, true],
    ['Salted Banana Chips', 'A1 Chips|Haldiram’s|Balaji|Chheda’s|Double Horse', 'banana crisps|kerala chips', '100 g|200 g|400 g|1 kg', 2290, true],
    ['Glucose Biscuits', 'Parle|Britannia|Anmol|Sunfeast', 'glucose cookies|chai biscuits', '50 g|100 g|200 g|400 g', 1540, true],
    ['Marie Biscuits', 'Parle|Britannia|Anmol|Sunfeast', 'marie gold|tea biscuit', '50 g|100 g|200 g|400 g', 1650, true],
    ['Cream Sandwich Biscuits', 'Parle|Britannia|Anmol|Sunfeast', 'cream cookies|sandwich biscuit', '50 g|100 g|200 g|400 g', 1990, true],
    ['Milk Rusk', 'Parle|Britannia|Anmol|Sunfeast', 'toast biscuit|tea rusk', '100 g|200 g|400 g|800 g', 2100, true],
    ['Soan Papdi', 'Haldiram’s|Bikaji|Bikano|GRB', 'patisa|son papdi|mithai', '200 g|250 g|500 g|1 kg', 1490, true],
    ['Gulab Jamun', 'Haldiram’s|Bikaji|Bikano|GRB', 'gulab jamoon|mithai|jamun sweet', '200 g|500 g|1 kg', 980, true]
  ]),
  ...staple('Oils & Ghee', [
    ['Pure Mustard Oil', 'Fortune|Patanjali|Dabur|Emami|Dhara|P Mark', 'sarson tel|tori ko tel|kachi ghani|mustard', '500 mL|1 L|2 L|5 L', 690, false],
    ['Groundnut Oil', 'Fortune|Patanjali|Dabur|Dhara|24 Mantra', 'peanut oil|moongphali tel', '500 mL|1 L|2 L|5 L', 820],
    ['Rice Bran Oil', 'Fortune|Patanjali|Dhara|Emami|Saffola', 'rice oil|bran cooking oil', '500 mL|1 L|2 L|5 L', 620],
    ['Sunflower Oil', 'Fortune|Patanjali|Dhara|Emami|Saffola', 'sunflower cooking oil|surajmukhi tel', '500 mL|1 L|2 L|5 L', 560],
    ['Sesame Oil', 'Idhayam|Patanjali|Dhara|Anjali|24 Mantra', 'gingelly oil|til tel|til ko tel', '500 mL|1 L|2 L|5 L', 860],
    ['Pure Cow Ghee', 'Amul|GRB|Aashirvaad|Patanjali|Mother Dairy|Anik', 'ghiu|ghi|clarified butter', '200 g|500 g|1 kg|2 kg|5 kg', 1360],
    ['Buffalo Ghee', 'Amul|GRB|Patanjali|Anik', 'desi ghee|buffalo ghiu', '200 g|500 g|1 kg|2 kg|5 kg', 1490]
  ]),
  ...staple('Tea & Drinks', [
    ['Black Tea', 'Brooke Bond|Tata Tea|Wagh Bakri|Society|Girnar|Tapal', 'chai|chiya|ctc tea|assam tea', '100 g|250 g|500 g|1 kg', 1250, false],
    ['Masala Tea', 'Brooke Bond|Tata Tea|Wagh Bakri|Society|Girnar|Tapal', 'masala chai|masala chiya|spiced tea', '100 g|250 g|500 g|1 kg', 1650, false],
    ['Green Tea', 'Organic India|Tata Tea|Wagh Bakri|Society|Girnar|Tapal', 'green chai|herbal tea', '50 g|100 g|250 g|500 g', 1920, false],
    ['Cardamom Tea', 'Girnar|Wagh Bakri|Society|Tapal', 'elaichi chai|cardamom chiya', '50 g|100 g|250 g|500 g', 1780, false],
    ['Mango Fruit Drink', 'Frooti|Maaza|Slice|Real|Paper Boat', 'mango juice|aam drink', '200 mL|250 mL|500 mL|1 L', 315, true],
    ['Rose Cordial', 'Hamdard|Mapro|Baidyanath', 'rooh afza|rose syrup|sharbat', '250 mL|500 mL|750 mL|1 L', 650, true],
    ['Lemon Soda', 'Limca|Catch|Jeeru|Lahori Zeera', 'lime soda|nimbu pani|soft drink', '200 mL|250 mL|500 mL|1 L', 370, true],
    ['Cola', 'Thums Up|Campa|Coca-Cola', 'soft drink|cola bottle', '200 mL|250 mL|500 mL|1 L', 410, true],
    ['Cumin Soda', 'Jeeru|Lahori Zeera|Catch', 'jeera soda|jal jeera drink', '200 mL|250 mL|500 mL|1 L', 400, true],
    ['Orange Soft Drink', 'Mirinda|Fanta|Campa', 'orange soda|orange drink', '200 mL|250 mL|500 mL|1 L', 390, true]
  ]),
  ...staple('Pickles & Pantry', [
    ['Mango Pickle', 'Mother’s Recipe|Priya|Bedekar|Pachranga|Nirapara|Aachi', 'aam achar|mango achaar|amba ko achar', '200 g|300 g|500 g|1 kg', 850],
    ['Mixed Vegetable Pickle', 'Mother’s Recipe|Priya|Bedekar|Pachranga|Nirapara|Aachi', 'mixed achaar|mix achar|vegetable pickle', '200 g|300 g|500 g|1 kg', 820],
    ['Lime Pickle', 'Mother’s Recipe|Priya|Bedekar|Pachranga|Nirapara|Aachi', 'nimbu achar|kagati ko achar', '200 g|300 g|500 g|1 kg', 850],
    ['Green Chilli Pickle', 'Mother’s Recipe|Priya|Bedekar|Pachranga|Nirapara|Aachi', 'hari mirch achar|khursani achar|chili pickle', '200 g|300 g|500 g|1 kg', 850],
    ['Ginger Garlic Paste', 'Mother’s Recipe|Priya|Ashoka|Dabur|ADF|Aachi', 'adrak lehsun|aduwa lasun', '200 g|300 g|500 g|1 kg', 830],
    ['Tamarind Paste', 'Mother’s Recipe|Priya|Ashoka|TRS|Heera|Aachi', 'imli paste|imli|tamarind concentrate', '200 g|300 g|500 g|1 kg', 980],
    ['Date Tamarind Chutney', 'Mother’s Recipe|Priya|Ashoka|Patak’s|Haldiram’s', 'imli chutney|sweet chutney|date chutney', '200 g|300 g|500 g|1 kg', 920],
    ['Mint Chutney', 'Mother’s Recipe|Priya|Ashoka|Patak’s|Haldiram’s', 'pudina chutney|hari chutney', '200 g|300 g|500 g|1 kg', 920],
    ['Urid Papad', 'Lijjat|TRS|Heera|Haldiram’s|Bikaji', 'papadum|pappad|papad|poppadom', '100 g|200 g|400 g|800 g', 790],
    ['Coconut Milk', 'Kara|Aroy-D|Chaokoh|Ayam|Maggi', 'nariyal milk|coconut milk', '200 mL|400 mL|500 mL|1 L', 615],
    ['Jaggery', 'TRS|Heera|Patanjali|24 Mantra|Organic Tattva', 'gur|gud|sakhar|chaku', '200 g|500 g|1 kg|2 kg', 650],
    ['Rock Salt', 'Tata Salt|TRS|Heera|Patanjali|Catch', 'sendha namak|pink salt|bire nun', '100 g|200 g|500 g|1 kg', 330],
    ['Black Salt', 'Tata Salt|TRS|Heera|Patanjali|Catch', 'kala namak|kalo nun', '100 g|200 g|500 g|1 kg', 380],
    ['Soya Chunks', 'Nutrela|Fortune|Patanjali|24 Mantra', 'soy nuggets|wadian|soya bari', '200 g|500 g|1 kg|2 kg', 615]
  ]),
  ...staple('Frozen Foods', [
    ['Plain Paratha', 'Ashoka|Haldiram’s|Shana|Deep|Kawan|Sumeru', 'parota|frozen paratha|parantha', '300 g|400 g|800 g|1.2 kg', 880],
    ['Aloo Paratha', 'Ashoka|Haldiram’s|Shana|Deep|Kawan|Sumeru', 'potato paratha|aloo parantha', '300 g|400 g|800 g|1.2 kg', 990],
    ['Frozen Samosa', 'Ashoka|Haldiram’s|Shana|Deep|Kawan|Sumeru', 'aloo samosa|punjabi samosa', '300 g|400 g|800 g|1.2 kg', 1060],
    ['Vegetable Momo', 'Himalayan Delights|2PM|Prasuma|Wow! Momo', 'veg momo|nepali dumplings|momos', '300 g|400 g|800 g|1.2 kg', 1670],
    ['Chicken Momo', 'Himalayan Delights|2PM|Prasuma|Wow! Momo', 'chicken dumplings|momos', '300 g|400 g|800 g|1.2 kg', 1800],
    ['Frozen Green Peas', 'Ashoka|Haldiram’s|Shana|Deep|Kawan|Safal', 'matar|hara peas|frozen matar', '300 g|400 g|800 g|1.2 kg', 620],
    ['Frozen Okra', 'Ashoka|Haldiram’s|Shana|Deep|Kawan|Safal', 'bhindi|lady finger|okra', '300 g|400 g|800 g|1.2 kg', 790],
    ['Frozen Grated Coconut', 'Ashoka|Shana|Deep|Kawan|Double Horse', 'nariyal|grated coconut', '300 g|400 g|800 g|1.2 kg', 895],
    ['Plain Naan', 'Ashoka|Haldiram’s|Shana|Deep|Kawan|Sumeru', 'tandoori naan|frozen naan', '300 g|400 g|800 g|1.2 kg', 820]
  ])
];

export const categories = [...new Set(families.map(family => family.category))];

const curated = [
  ['Pure Basmati Rice', 'Tilda', '5 kg', 4, 8120, 62, 'tilda', 'TIL-BAS-5'],
  ['Garam Masala', 'Everest', '100 g', 12, 3210, 46, 'everest', 'EVE-GRM-100'],
  ['Chicken Instant Noodles', 'Wai Wai', '75 g', 30, 2360, 41, 'wai-wai', 'WAI-CHK-075'],
  ['Toor Dal', 'TRS', '2 kg', 6, 6050, 37, 'trs', 'TRS-TOO-2'],
  ['Whole Wheat Atta', 'Aashirvaad', '5 kg', 4, 6340, 32, 'aashirvaad', 'ASH-ATT-5'],
  ['Masala Instant Noodles', 'Maggi', '70 g', 48, 3650, 0, 'maggi', 'MAG-MAS-070'],
  ['Mango Pickle', 'Mother’s Recipe', '500 g', 12, 4980, 21, 'pickle', 'MOT-MAN-500'],
  ['Pure Mustard Oil', 'Fortune', '1 L', 12, 7670, 27, 'mustard-oil', 'FOR-MUS-1'],
  ['Masoor Dal', 'Heera', '1 kg', 10, 4290, 3, 'masoor', 'HEE-MAS-1'],
  ['Mango Fruit Drink', 'Frooti', '250 mL', 24, 2820, 29, null, 'FRO-MAN-250'],
  ['Punjabi Tadka Mix', 'Haldiram’s', '200 g', 12, 4190, 34, null, 'HAL-PUN-200'],
  ['Flattened Rice', 'TRS', '1 kg', 10, 3830, 42, null, 'TRS-POH-1']
];

const packNumbers = [4, 6, 12, 24];
const key = (name, brand, size, units) => `${name}:${brand}:${size}:${units}`;
export function makeCatalog() {
  const all = [];
  const combinations = new Set();
  function add(family, brand, size, units, price, stock, image, sku) {
    const id = `p${String(all.length + 1).padStart(4, '0')}`;
    const aisle = categories.indexOf(family.category) + 1;
    const index = all.length;
    combinations.add(key(family.name, brand, size, units));
    all.push({
      id, name: family.name, brand, category: family.category, size, unitsPerCase: units,
      sku: sku ?? `${brand.replace(/[^a-z0-9]/gi, '').slice(0, 3).toUpperCase()}-${String(index + 1).padStart(4, '0')}`,
      pack: `${units} × ${size}`, price, stock, image: image ?? null, aliases: family.aliases,
      taxable: family.note ?? false, active: true,
      location: `${String.fromCharCode(64 + aisle)}${String(index % 18 + 1).padStart(2, '0')}`
    });
  }
  for (const [name, brand, size, units, price, stock, image, sku] of curated) {
    add(families.find(family => family.name === name), brand, size, units, price, stock, image, sku);
  }
  for (const unitsIndex of [0, 1, 2, 3]) {
    for (const family of families) {
      for (const brand of family.brands) {
        for (const size of family.sizes.split('|')) {
          const quantity = Number.parseFloat(size);
          const weight = size.endsWith('kg') || size.endsWith(' L') ? quantity : quantity / 1000;
          const units = weight >= 20 ? packNumbers[unitsIndex] / 2 : packNumbers[unitsIndex];
          if (combinations.has(key(family.name, brand, size, units))) continue;
          const stock = all.length % 39 === 0 ? 0 : 4 + (all.length * 17) % 100;
          const price = Math.max(899, Math.round((family.price * weight * units * (90 + all.length % 15)) / 1000) * 10);
          add(family, brand, size, units, price, stock);
          if (all.length === 5244) return all;
        }
      }
    }
  }
  return all;
}
