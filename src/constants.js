export const COLORS = {
    GRASS_LIGHT: 0x56a12a,
    GRASS_DARK: 0x488b21,
    SUN: 0xffd700,
    PEASHOOTER: 0x4CAF50,
    SUNFLOWER: 0xFFEB3B,
    WALLNUT: 0x795548,
    CHERRY_BOMB: 0xF44336,
    SNOW_PEA: 0x00BCD4,
    CHOMPER: 0x9C27B0,
    REPEATER: 0x2E7D32,
    PUFF_SHROOM: 0xE1BEE7,
    FUME_SHROOM: 0x7B1FA2,
    GRAVE_BUSTER: 0x4E342E,
    HYPNO_SHROOM: 0xFF4081,
    SCAREDY_SHROOM: 0xBA68C8,
    ICE_SHROOM: 0x81D4FA,
    DOOM_SHROOM: 0x212121,
    LILY_PAD: 0x8BC34A,
    SQUASH: 0xFFC107,
    THREEPEATER: 0x43A047,
    TANGLE_KELP: 0x006064,
    JALAPENO: 0xD32F2F,
    SPIKEWEED: 0x388E3C,
    ZOMBIE: 0x9E9E9E,
    CONEHEAD: 0xFF9800,
    BUCKETHEAD: 0x757575,
    POLE_VAULT: 0xCDDC39,
    NEWSPAPER: 0xFFF9C4,
    SCREEN_DOOR: 0x607D8B,
    FOOTBALL: 0xFF5722,
    DANCING: 0x673AB7,
    DIGGER: 0x795548,
    FLAG: 0xF44336,
    PEA: 0xCDDC39,
    ICE_PEA: 0xE0F7FA,
    UI_BG: 0x212121,
    TEXT: 0xffffff,
    CARD_SEL: 0x4caf50,
    CARD_UNSEL: 0x333333
};

export const GRID = {
    ROWS: 7,
    COLS: 10,
    CELL_SIZE: 100,
    OFFSET_X: 180,
    OFFSET_Y: 150
};

export const PLANTS = {
    SUNFLOWER: { name: '向日葵', cost: 50, hp: 100, cooldown: 5000, color: COLORS.SUNFLOWER, type: 'producer' },
    PEASHOOTER: { name: '豌豆射手', cost: 100, hp: 150, cooldown: 3000, color: COLORS.PEASHOOTER, type: 'shooter' },
    WALLNUT: { name: '坚果墙', cost: 50, hp: 4000, cooldown: 8000, color: COLORS.WALLNUT, type: 'wall' },
    CHERRY_BOMB: { name: '樱桃炸弹', cost: 150, hp: 100, cooldown: 15000, color: COLORS.CHERRY_BOMB, type: 'explosive' },
    SNOW_PEA: { name: '寒冰射手', cost: 175, hp: 150, cooldown: 5000, color: COLORS.SNOW_PEA, type: 'shooter_ice' },
    CHOMPER: { name: '大嘴花', cost: 150, hp: 150, cooldown: 5000, color: COLORS.CHOMPER, type: 'eater' },
    REPEATER: { name: '双发射手', cost: 200, hp: 150, cooldown: 3000, color: COLORS.REPEATER, type: 'shooter_double' },
    PUFF_SHROOM: { name: '小喷菇', cost: 0, hp: 100, cooldown: 3000, color: COLORS.PUFF_SHROOM, type: 'shooter_short' },
    FUME_SHROOM: { name: '大喷菇', cost: 75, hp: 150, cooldown: 5000, color: COLORS.FUME_SHROOM, type: 'shooter_pierce' },
    GRAVE_BUSTER: { name: '吃墓者', cost: 75, hp: 100, cooldown: 5000, color: COLORS.GRAVE_BUSTER, type: 'utility' },
    HYPNO_SHROOM: { name: '魅惑菇', cost: 75, hp: 100, cooldown: 5000, color: COLORS.HYPNO_SHROOM, type: 'utility' },
    SCAREDY_SHROOM: { name: '胆小菇', cost: 25, hp: 100, cooldown: 3000, color: COLORS.SCAREDY_SHROOM, type: 'shooter' },
    ICE_SHROOM: { name: '寒冰菇', cost: 75, hp: 100, cooldown: 10000, color: COLORS.ICE_SHROOM, type: 'freeze' },
    DOOM_SHROOM: { name: '末日菇', cost: 125, hp: 100, cooldown: 15000, color: COLORS.DOOM_SHROOM, type: 'explosive_large' },
    LILY_PAD: { name: '睡莲', cost: 25, hp: 100, cooldown: 3000, color: COLORS.LILY_PAD, type: 'utility' },
    SQUASH: { name: '窝瓜', cost: 50, hp: 100, cooldown: 5000, color: COLORS.SQUASH, type: 'crusher' },
    THREEPEATER: { name: '三线射手', cost: 325, hp: 150, cooldown: 5000, color: COLORS.THREEPEATER, type: 'shooter_triple' },
    TANGLE_KELP: { name: '缠绕水草', cost: 25, hp: 100, cooldown: 5000, color: COLORS.TANGLE_KELP, type: 'utility' },
    JALAPENO: { name: '火爆辣椒', cost: 125, hp: 100, cooldown: 10000, color: COLORS.JALAPENO, type: 'explosive_row' },
    SPIKEWEED: { name: '地刺', cost: 100, hp: 100, cooldown: 5000, color: COLORS.SPIKEWEED, type: 'trapped' }
};

export const ZOMBIES = {
    NORMAL: { hp: 100, speed: 20, damage: 10, color: COLORS.ZOMBIE, name: '僵尸' },
    FLAG: { hp: 100, speed: 25, damage: 10, color: COLORS.FLAG, name: '旗帜僵尸' },
    CONEHEAD: { hp: 250, speed: 20, damage: 10, color: COLORS.CONEHEAD, name: '路障僵尸' },
    BUCKETHEAD: { hp: 500, speed: 20, damage: 10, color: COLORS.BUCKETHEAD, name: '铁桶僵尸' },
    POLE_VAULT: { hp: 200, speed: 40, damage: 10, color: COLORS.POLE_VAULT, name: '撑杆僵尸', ability: 'jump' },
    NEWSPAPER: { hp: 200, speed: 20, damage: 10, color: COLORS.NEWSPAPER, name: '读报僵尸', ability: 'rage' },
    SCREEN_DOOR: { hp: 400, speed: 20, damage: 10, color: COLORS.SCREEN_DOOR, name: '铁门僵尸' },
    FOOTBALL: { hp: 600, speed: 45, damage: 20, color: COLORS.FOOTBALL, name: '橄榄球僵尸' },
    DANCING: { hp: 300, speed: 25, damage: 10, color: COLORS.DANCING, name: '舞者僵尸', ability: 'summon' },
    DIGGER: { hp: 200, speed: 30, damage: 10, color: COLORS.DIGGER, name: '矿工僵尸', ability: 'dig' }
};

// 僵尸能力数值表。键与 ZOMBIES 中各僵尸的 ability 字段一一对应（大写），
// 能力的触发条件、倍率、表现时长统一收在这里，场景代码不裸写数值。
// 后续 summon（舞者）、dig（矿工）的数值也按同口径加在这张表里。
export const ABILITIES = {
    // 撑杆僵尸 'jump'：碰到第一株植物时越过它落到后方
    JUMP: {
        POLE_COLOR: 0x8d6e63, // 撑杆颜色
        RISE: 80,             // 腾空高度（像素）
        DURATION: 450,        // 跳跃总时长（毫秒）
        LAND_CELLS: 0.8,      // 落点在被跳植物后方多少格
        POLE_FADE: 300        // 杆子消失表现时长（毫秒）
    },
    // 读报僵尸 'rage'：报纸是独立血条，先于本体承伤；
    // 报纸血量掉光那一刻一次性完成撕报、变色、提速
    RAGE: {
        NEWSPAPER_HP: 60,     // 报纸独立血条
        SPEED_MULT: 3,        // 狂暴移速倍率，与寒冰减速按乘法叠加
        TINT: 0xff5555,       // 狂暴色调
        TEAR_FADE: 350        // 撕报表现时长（毫秒）
    }
};
