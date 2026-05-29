# ===== CONSTANTS =====
PASSMED_CATEGORIES = {
    '0': 'Miscellaneous', '1': 'Dermatology', '2': 'ENT',
    '3': 'Ethics & Law', '4': 'Medicine', '5': 'Musculoskeletal',
    '6': 'Obstetrics & Gynaecology', '7': 'Ophthalmology',
    '8': 'Paediatrics', '9': 'Pharmacology & Toxicology',
    '10': 'Psychiatry', '11': 'Statistics & Epidemiology',
    '12': 'Surgery & Anaesthetics'
}
USMLE_SYSTEMS = [
    'Allergy & Immunology', 'Biochemistry (General Principles)', 'Biostatistics & Epidemiology',
    'Cardiovascular System', 'Dermatology', 'Ear, Nose & Throat (ENT)',
    'Endocrine, Diabetes & Metabolism', 'Female Reproductive System & Breast',
    'Gastrointestinal & Nutrition', 'Genetics (General Principles)',
    'Hematology & Oncology', 'Infectious Diseases', 'Male Reproductive System',
    'Nervous System', 'Ophthalmology', 'Pharmacology (General Principles)',
    'Pregnancy, Childbirth & Puerperium', 'Psychiatric/Behavioral & Substance Use Disorder',
    'Pulmonary & Critical Care', 'Renal, Urinary Systems & Electrolytes',
    'Rheumatology/Orthopedics & Sports', 'Social Sciences (Ethics/Legal/Professional)'
]
SPECIALTIES = [
    {"name": 'Cardiology', "keywords": ['cardio', 'heart', 'ecg', 'arrhythmia', 'murmur', 'angina', 'myocardial', 'atrial', 'ventricular', 'valve', 'aortic', 'mitral', 'hypertension', 'coronary'], "color": 'var(--coral-deep)'},
    {"name": 'Respiratory', "keywords": ['respiratory', 'pulmonary', 'lung', 'asthma', 'copd', 'pneumonia', 'breathless', 'dyspnoea', 'cough', 'pneumothorax', 'pleural', 'bronch'], "color": 'var(--teal)'},
    {"name": 'Gastroenterology', "keywords": ['gastro', 'liver', 'hepat', 'bowel', 'intestin', 'colon', 'abdominal pain', 'diarrh', 'constipat', 'crohn', 'colitis', 'pancrea', 'gall', 'oesophag'], "color": 'var(--amber-deep)'},
    {"name": 'Neurology', "keywords": ['neuro', 'brain', 'stroke', 'seizure', 'epilep', 'headache', 'migraine', 'meningit', 'multiple sclerosis', 'parkinson', 'dementia', 'nerve'], "color": 'var(--lilac)'},
    {"name": 'Endocrinology', "keywords": ['endocrin', 'diabet', 'thyroid', 'adrenal', 'pituitary', 'insulin', 'cortisol', 'cushing', 'addison', 'hormone', 'acromegaly'], "color": 'var(--coral)'},
    {"name": 'Musculoskeletal', "keywords": ['musculoskeletal', 'orthopaedic', 'fracture', 'arthrit', 'joint', 'bone', 'back pain', 'osteo', 'rheumat', 'gout', 'lupus'], "color": 'var(--coral)'},
    {"name": 'Renal', "keywords": ['renal', 'kidney', 'urinar', 'electrolyte', 'potassium', 'sodium', 'dialysis', 'nephr', 'glomerul', 'uti', 'proteinuria'], "color": 'var(--mint)'},
    {"name": 'Haematology', "keywords": ['haemat', 'blood', 'anaemia', 'anemia', 'leukae', 'lymphoma', 'thrombo', 'coagul', 'bleeding', 'platelet', 'sickle', 'iron'], "color": 'var(--lilac)'},
    {"name": 'Psychiatry', "keywords": ['psychiatr', 'mental', 'depress', 'anxiety', 'schizo', 'bipolar', 'psychosis', 'eating disorder', 'suicide', 'ocd', 'ptsd'], "color": 'var(--lilac)'},
    {"name": 'Dermatology', "keywords": ['dermat', 'skin', 'rash', 'eczema', 'psoriasis', 'melanoma', 'acne', 'urticaria', 'mole', 'lesion'], "color": 'var(--coral-deep)'},
    {"name": 'Paediatrics', "keywords": ['paediatr', 'pediatr', 'child', 'infant', 'neonat', 'baby', 'fever in child', 'vaccin', 'developmental'], "color": 'var(--green)'},
    {"name": 'Surgery', "keywords": ['surgery', 'surgical', 'anaesthet', 'pre-operat', 'post-operat', 'appendic', 'hernia', 'cholecystect', 'laparoscop'], "color": 'var(--red)'},
    {"name": 'O&G', "keywords": ['obstetric', 'gynaecol', 'pregnan', 'labour', 'contracepti', 'menstrua', 'pcos', 'ectopic', 'miscarriage', 'caesarean', 'cervic'], "color": 'var(--coral)'},
    {"name": 'Ophthalmology', "keywords": ['ophthalm', 'eye', 'vision', 'glaucoma', 'cataract', 'retin', 'macular', 'visual', 'pupil'], "color": 'var(--teal)'},
    {"name": 'ENT', "keywords": ['ent', 'ear', 'nose', 'throat', 'tonsil', 'sinusit', 'hearing', 'otitis', 'epistaxis', 'vertigo', 'deafness'], "color": 'var(--amber-deep)'},
    {"name": 'Infectious Disease', "keywords": ['infect', 'hiv', 'tuberculosis', 'malaria', 'sepsis', 'antibiot', 'virus', 'bacteria', 'fungal', 'hepatitis', 'meningit'], "color": 'var(--red)'},
]

# ===== APP STATE =====
App = {
    "questions": {"quesmed": None, "passmed": None, "usmle": None},
    "stationIndex": None,
    "currentPage": 'landing',
    "quiz": None,
    "exam": None,
    "osceTimer": None,
    "progress": JSON.parse(localStorage.getItem('omnimed_progress') or JSON.stringify({
        "totalAnswered": 0, "totalCorrect": 0, "sessionsCompleted": 0, "osceViewed": 0,
        "history": [], "topicStats": {}, "streak": 0, "lastStudyDate": None,
        "seenQuestions": {}, "incorrectQuestions": [], "dailyGoal": 30, "dailyProgress": {},
        "practicedStations": {}, "confidenceStats": {"knew": 0, "educated": 0, "lucky": 0, "none": 0}
    })),
    "bookmarks": JSON.parse(localStorage.getItem('omnimed_bookmarks') or '[]'),
    "notes": JSON.parse(localStorage.getItem('omnimed_notes') or '{}'),
}
if not App.progress.seenQuestions:
    App.progress.seenQuestions = {}
if not App.progress.incorrectQuestions:
    App.progress.incorrectQuestions = []
if not App.progress.dailyGoal:
    App.progress.dailyGoal = 30
if not App.progress.dailyProgress:
    App.progress.dailyProgress = {}
if not App.progress.practicedStations:
    App.progress.practicedStations = {}
if not App.progress.confidenceStats:
    App.progress.confidenceStats = {"knew": 0, "educated": 0, "lucky": 0, "none": 0}

srData = JSON.parse(localStorage.getItem('omnimed_sr') or '{}')
