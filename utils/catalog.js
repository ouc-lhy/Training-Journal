const { SCHEMA_VERSION } = require('./constants');

const CATEGORY_SEEDS = [
  { id: 'cat_cardio', name: '有氧', builtIn: true },
  { id: 'cat_chest', name: '胸', builtIn: true },
  { id: 'cat_shoulders', name: '肩', builtIn: true },
  { id: 'cat_back', name: '背', builtIn: true },
  { id: 'cat_legs', name: '腿', builtIn: true },
  { id: 'cat_arms', name: '手臂', builtIn: true },
  { id: 'cat_abs', name: '腹部', builtIn: true },
  { id: 'cat_waist', name: '腰部', builtIn: true }
];

const ACTION_SEEDS = [
  ['cat_cardio', 'a_walk', '快走', 'cardio'],
  ['cat_cardio', 'a_jog', '慢跑', 'cardio'],
  ['cat_cardio', 'a_bike', '骑行', 'cardio'],
  ['cat_cardio', 'a_rope', '跳绳', 'cardio'],
  ['cat_cardio', 'a_elliptical', '椭圆机', 'cardio'],
  ['cat_cardio', 'a_rower', '划船机', 'cardio'],

  ['cat_chest', 'a_barbell_bench', '杠铃卧推', 'strength'],
  ['cat_chest', 'a_dumbbell_bench', '哑铃卧推', 'strength'],
  ['cat_chest', 'a_incline_db_bench', '上斜哑铃卧推', 'strength'],
  ['cat_chest', 'a_pec_deck', '器械夹胸', 'strength'],
  ['cat_chest', 'a_pushup', '俯卧撑', 'bodyweight'],
  ['cat_chest', 'a_dip', '双杠臂屈伸', 'bodyweight'],

  ['cat_shoulders', 'a_seated_db_press', '坐姿哑铃推举', 'strength'],
  ['cat_shoulders', 'a_barbell_ohp', '杠铃推举', 'strength'],
  ['cat_shoulders', 'a_db_lateral_raise', '哑铃侧平举', 'strength'],
  ['cat_shoulders', 'a_db_front_raise', '哑铃前平举', 'strength'],
  ['cat_shoulders', 'a_bentover_db_fly', '俯身哑铃飞鸟', 'strength'],
  ['cat_shoulders', 'a_face_pull', '绳索面拉', 'strength'],

  ['cat_back', 'a_pullup', '引体向上', 'bodyweight'],
  ['cat_back', 'a_lat_pulldown', '高位下拉', 'strength'],
  ['cat_back', 'a_seated_row', '坐姿划船', 'strength'],
  ['cat_back', 'a_barbell_row', '杠铃划船', 'strength'],
  ['cat_back', 'a_one_arm_db_row', '单臂哑铃划船', 'strength'],
  ['cat_back', 'a_straight_arm_pulldown', '直臂下压', 'strength'],

  ['cat_legs', 'a_barbell_squat', '杠铃深蹲', 'strength'],
  ['cat_legs', 'a_leg_press', '腿举', 'strength'],
  ['cat_legs', 'a_leg_extension', '腿屈伸', 'strength'],
  ['cat_legs', 'a_leg_curl', '腿弯举', 'strength'],
  ['cat_legs', 'a_db_lunge', '哑铃箭步蹲', 'strength'],
  ['cat_legs', 'a_bodyweight_squat', '徒手深蹲', 'bodyweight'],

  ['cat_arms', 'a_db_curl', '哑铃弯举', 'strength'],
  ['cat_arms', 'a_barbell_curl', '杠铃弯举', 'strength'],
  ['cat_arms', 'a_hammer_curl', '锤式弯举', 'strength'],
  ['cat_arms', 'a_tricep_pushdown', '绳索下压', 'strength'],
  ['cat_arms', 'a_lying_barbell_ext', '仰卧杠铃臂屈伸', 'strength'],
  ['cat_arms', 'a_close_pushup', '窄距俯卧撑', 'bodyweight'],

  ['cat_abs', 'a_crunch', '卷腹', 'bodyweight'],
  ['cat_abs', 'a_lying_leg_raise', '仰卧举腿', 'bodyweight'],
  ['cat_abs', 'a_plank', '平板支撑', 'timed'],
  ['cat_abs', 'a_russian_twist', '俄罗斯转体', 'bodyweight'],
  ['cat_abs', 'a_hanging_leg_raise', '悬垂举腿', 'bodyweight'],
  ['cat_abs', 'a_ab_wheel', '健腹轮', 'bodyweight'],

  ['cat_waist', 'a_superman', '小燕飞', 'bodyweight'],
  ['cat_waist', 'a_glute_bridge', '臀桥', 'bodyweight'],
  ['cat_waist', 'a_bird_dog', '鸟狗式', 'bodyweight'],
  ['cat_waist', 'a_side_plank', '侧桥', 'timed'],
  ['cat_waist', 'a_hyperextension', '罗马椅挺身', 'bodyweight'],
  ['cat_waist', 'a_farmer_walk', '农夫行走', 'strength']
].map(([categoryId, id, name, type]) => ({
  id,
  categoryId,
  name,
  type,
  builtIn: true,
  enabled: true
}));

function createInitialState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    categories: CATEGORY_SEEDS.map((category) => ({
      ...category,
      enabled: true
    })),
    actions: ACTION_SEEDS.map((action) => ({ ...action })),
    plans: [],
    workouts: [],
    missedEvents: [],
    bodyRecords: [],
    customMetrics: []
  };
}

module.exports = {
  CATEGORY_SEEDS,
  ACTION_SEEDS,
  createInitialState
};
