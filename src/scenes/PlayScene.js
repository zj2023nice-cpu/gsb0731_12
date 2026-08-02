import Phaser from 'phaser';
import { COLORS, GRID, PLANTS, ZOMBIES } from '../constants';
import { levelData } from '../mock/levelData';

export class PlayScene extends Phaser.Scene {
    constructor() {
        super('PlayScene');
    }

    init() {
        const config = levelData.level1;
        this.sun = config.initialSun;
        this.grid = [];
        this.selectedPlant = null;
        this.zombieSpawnTimer = 0;
        this.gameOver = false;
        this.isWin = false;
        this.zombieSpawnRate = config.zombieSpawnRate;
        this.zombiesSpawned = 0;
        this.zombiesTarget = 50; // More zombies for the all-star cast
    }

    create() {
        const { width, height } = this.scale;
        this.drawBackground();
        this.createGrid();

        this.physics.world.setBounds(0, 0, width, height);

        this.plants = this.add.group();
        this.zombies = this.physics.add.group();
        this.bullets = this.physics.add.group();
        this.suns = this.add.group();

        // Overlap detections
        this.physics.add.overlap(this.bullets, this.zombies, this.handleBulletHit, null, this);

        // Zombie ability dispatch table: keyed by the `ability` string in ZOMBIES.
        // Every ability-bearing zombie gets a per-frame `abilityUpdate` hook wired
        // from this table in spawnZombie(). New abilities plug in here.
        this.zombieAbilities = this.createZombieAbilities();

        this.createParticles();

        this.time.addEvent({
            delay: 4500,
            callback: this.spawnSkySun,
            callbackScope: this,
            loop: true
        });

        this.registry.set('sun', this.sun);
    }

    createParticles() {
        this.impactEmitter = this.add.particles(0, 0, 'pea', {
            scale: { start: 0.4, end: 0 },
            speed: { min: 50, max: 150 },
            lifespan: 300,
            gravityY: 200,
            emitting: false
        });

        this.sunEmitter = this.add.particles(0, 0, 'sun', {
            scale: { start: 0.2, end: 0 },
            speed: { min: 20, max: 100 },
            lifespan: 500,
            blendMode: 'ADD',
            emitting: false
        });
    }

    drawBackground() {
        const { width, height } = this.scale;
        const g = this.add.graphics();

        g.fillGradientStyle(0x0a1a0a, 0x0a1a0a, 0x011a01, 0x011a01, 1);
        g.fillRect(0, 0, width, height);

        const cellW = GRID.CELL_SIZE;
        this.startX = 240; // Moved right for wider sidebar
        this.startY = GRID.OFFSET_Y;

        for (let r = 0; r < GRID.ROWS; r++) {
            for (let c = 0; c < GRID.COLS; c++) {
                const isEven = (r + c) % 2 === 0;
                const x = this.startX + c * cellW;
                const y = this.startY + r * cellW;

                g.fillStyle(isEven ? 0x2e7d32 : 0x1b5e20, 0.9);
                g.fillRoundedRect(x + 5, y + 5, cellW - 10, cellW - 10, 18);
            }
        }
    }

    createGrid() {
        const cellW = GRID.CELL_SIZE;
        for (let r = 0; r < GRID.ROWS; r++) {
            this.grid[r] = [];
            for (let c = 0; c < GRID.COLS; c++) {
                const x = this.startX + c * cellW + cellW / 2;
                const y = this.startY + r * cellW + cellW / 2;

                const cell = this.add.rectangle(x, y, cellW - 12, cellW - 12, 0xffffff, 0);
                cell.setInteractive();
                cell.on('pointerdown', () => this.placePlant(r, c));
                cell.on('pointerover', () => cell.setFillStyle(0xffffff, 0.1));
                cell.on('pointerout', () => cell.setFillStyle(0xffffff, 0));

                this.grid[r][c] = { x, y, plant: null };
            }
        }
    }

    update(time, delta) {
        if (this.gameOver || this.isWin) return;

        this.zombieSpawnTimer += delta;
        if (this.zombieSpawnTimer > this.zombieSpawnRate && this.zombiesSpawned < this.zombiesTarget) {
            this.spawnZombie();
            this.zombieSpawnTimer = 0;
            this.zombiesSpawned++;
        }

        this.plants.children.iterate(plant => {
            if (plant && plant.active && plant.customUpdate) {
                plant.customUpdate(time, delta);
            }
        });

        this.zombies.children.iterate(zombie => {
            if (!zombie || !zombie.active) return;

            if (zombie.x < this.startX - 40) {
                this.endGame();
                return;
            }

            // Handle freezing
            if (zombie.isFrozen) {
                if (time > zombie.freezeEndTime) {
                    zombie.isFrozen = false;
                    zombie.clearTint();
                } else {
                    zombie.body.setVelocityX(0);
                    return;
                }
            }

            let blockingPlant = null;
            this.plants.children.iterate(plant => {
                if (plant && plant.active && plant.row === zombie.row) {
                    const dx = zombie.x - plant.x;
                    if (dx > 0 && dx < 60) {
                        blockingPlant = plant;
                    }
                }
            });

            // Ability layer: give ability-bearing zombies a chance to act this frame.
            // If the hook returns true it has taken control of movement this frame,
            // so the default block/attack/move logic below is skipped.
            if (zombie.abilityUpdate && zombie.abilityUpdate(time, delta, blockingPlant)) {
                return;
            }

            if (blockingPlant) {
                zombie.body.setVelocityX(0);
                this.handleZombieAttack(zombie, blockingPlant, time);
            } else {
                zombie.body.setVelocityX(-zombie.speed * this.getZombieSpeedMultiplier(zombie));
            }
        });

        if (this.zombiesSpawned >= this.zombiesTarget && this.zombies.countActive() === 0 && !this.isWin) {
            this.winGame();
        }
    }

    handleZombieAttack(zombie, plant, time) {
        if (time > (zombie.lastAttackTime || 0) + 1000) {
            zombie.lastAttackTime = time;

            this.tweens.add({ targets: zombie, x: zombie.x - 6, yoyo: true, duration: 100 });

            plant.hp -= zombie.damage || 10;
            const maxHp = PLANTS[plant.type].hp;
            plant.setAlpha(Math.max(0.4, plant.hp / maxHp));

            if (plant.hp <= 0) {
                this.grid[plant.row][plant.col].plant = null;
                plant.destroy();
                zombie.clearTint();
            }
        }
    }

    spawnSkySun() {
        const x = Phaser.Math.Between(this.startX, this.scale.width - 100);
        const sun = this.add.sprite(x, -60, 'sun').setInteractive();
        this.suns.add(sun);
        this.tweens.add({
            targets: sun,
            y: Phaser.Math.Between(200, this.scale.height - 120),
            duration: 3500,
            ease: 'Cubic.out'
        });
        sun.on('pointerdown', () => this.collectSun(sun));
    }

    collectSun(sun) {
        this.sun += 25;
        this.registry.set('sun', this.sun);
        this.sunEmitter.emitParticleAt(sun.x, sun.y, 8);
        this.tweens.add({
            targets: sun,
            x: 80, y: 60, scale: 0.4, alpha: 0.5,
            duration: 700, ease: 'Back.in',
            onComplete: () => { if (sun.active) sun.destroy(); }
        });
    }

    placePlant(row, col) {
        const key = this.registry.get('selectedPlant');
        if (!key) return;

        const data = PLANTS[key];
        if (this.sun < data.cost || this.grid[row][col].plant) return;

        this.sun -= data.cost;
        this.registry.set('sun', this.sun);

        const { x, y } = this.grid[row][col];
        const plant = this.add.sprite(x, y, key.toLowerCase());

        plant.type = key;
        plant.hp = data.hp;
        plant.row = row;
        plant.col = col;
        plant.lastActionTime = 0;

        this.setupPlantAbilities(plant, data);

        this.plants.add(plant);
        this.grid[row][col].plant = plant;

        plant.setScale(0).setAlpha(0);
        this.tweens.add({ targets: plant, scale: 1, alpha: 1, duration: 400, ease: 'Back.out' });
        this.registry.set('selectedPlant', null);
    }

    setupPlantAbilities(plant, data) {
        const type = data.type;

        if (type === 'producer') {
            plant.customUpdate = (time) => {
                if (time > plant.lastActionTime + 12000) {
                    this.genPlantSun(plant);
                    plant.lastActionTime = time;
                }
            };
        } else if (type.includes('shooter')) {
            const isIce = type.includes('ice');
            const isDouble = type.includes('double');
            const isTriple = type.includes('triple');

            plant.customUpdate = (time) => {
                const interval = 2000;
                if (time > plant.lastActionTime + interval) {
                    const hasZombie = this.zombies.getChildren().some(z =>
                        z.active && z.row === plant.row && z.x > plant.x
                    );
                    if (hasZombie) {
                        this.shoot(plant, isIce);
                        if (isDouble) this.time.delayedCall(200, () => this.shoot(plant, isIce));
                        if (isTriple) {
                            // Logic for triple shooter is complex, simplified to shooting multiple rows
                            this.shootInRow(plant.row - 1, plant.x, isIce);
                            this.shootInRow(plant.row + 1, plant.x, isIce);
                        }
                        plant.lastActionTime = time;
                    }
                }
            };
        } else if (type === 'explosive') {
            this.time.delayedCall(1000, () => {
                this.explode(plant.x, plant.y, 150, 500);
                plant.destroy();
                this.grid[plant.row][plant.col].plant = null;
            });
        }
        // Add more special behaviors here as needed
    }

    shoot(plant, isIce = false) {
        const bulletKey = isIce ? 'ice_pea' : 'pea';
        const pea = this.physics.add.sprite(plant.x + 35, plant.y - 12, bulletKey);
        pea.isIce = isIce;
        this.bullets.add(pea);
        pea.body.setVelocityX(400);
        this.impactEmitter.emitParticleAt(plant.x + 35, plant.y - 12, 3);
    }

    shootInRow(row, x, isIce) {
        if (row < 0 || row >= GRID.ROWS) return;
        const y = this.startY + row * GRID.CELL_SIZE + GRID.CELL_SIZE / 2;
        const bulletKey = isIce ? 'ice_pea' : 'pea';
        const pea = this.physics.add.sprite(x + 35, y - 12, bulletKey);
        pea.isIce = isIce;
        this.bullets.add(pea);
        pea.body.setVelocityX(400);
    }

    explode(x, y, radius, damage) {
        // Visual effect
        const circle = this.add.circle(x, y, radius, 0xff5500, 0.5);
        this.tweens.add({ targets: circle, scale: 1.5, alpha: 0, duration: 500, onComplete: () => circle.destroy() });

        this.zombies.children.iterate(zombie => {
            if (zombie && zombie.active) {
                const dist = Phaser.Math.Distance.Between(x, y, zombie.x, zombie.y);
                if (dist < radius) {
                    zombie.hp -= damage;
                    if (zombie.hp <= 0) zombie.destroy();
                }
            }
        });
    }

    genPlantSun(plant) {
        const sun = this.add.sprite(plant.x, plant.y, 'sun').setInteractive().setScale(0.8);
        this.suns.add(sun);
        this.tweens.add({
            targets: sun,
            x: plant.x + Phaser.Math.Between(-50, 50),
            y: plant.y + Phaser.Math.Between(40, 60),
            duration: 600,
            onComplete: () => {
                this.time.delayedCall(7000, () => { if (sun.active) sun.destroy(); });
            }
        });
        sun.on('pointerdown', () => this.collectSun(sun));
    }

    // ---- Zombie ability framework ----------------------------------------
    // Each entry keys off the `ability` string in ZOMBIES and is an installer
    // that attaches a per-frame `abilityUpdate(time, delta, blockingPlant)` hook
    // to the zombie. The hook returns true when it has taken over movement for
    // this frame (so PlayScene's default walk/attack logic is skipped).
    createZombieAbilities() {
        return {
            // 撑杆跳：碰到第一株植物时越过它，落到后面继续走，只跳一次。
            jump: (zombie, config) => {
                zombie.hasVaulted = false;
                zombie.isVaulting = false;
                zombie.abilityUpdate = (time, delta, blockingPlant) => {
                    if (zombie.isVaulting) {
                        zombie.body.setVelocityX(0);
                        return true;
                    }
                    if (!zombie.hasVaulted && blockingPlant) {
                        this.poleVault(zombie, blockingPlant);
                        return true;
                    }
                    return false;
                };
            },
            // 狂暴：报纸是一份独立血条，只被子弹打才掉；打光那一刻做一次干净的
            // 状态切换（撕报 + 变色 + 提速），之后每帧只在狂暴态里合成速度。
            rage: (zombie, config) => {
                zombie.paperHp = config.paperHp;
                zombie.rageSpeedMultiplier = config.rageSpeedMultiplier;

                // 报纸贴图挂在僵尸身上，跟随其移动。
                const paper = this.add.rectangle(zombie.x - 22, zombie.y + 4, 34, 44, 0xfafafa)
                    .setStrokeStyle(2, 0x9e9e9e);
                zombie.paper = paper;

                // 若僵尸被其他途径（如爆炸直接扣本体血）消灭，一并清掉报纸贴图。
                zombie.once('destroy', () => { if (paper.active) paper.destroy(); });

                // 受击钩子：狂暴前，子弹先打报纸，报纸吸满伤害；打空触发狂暴。
                zombie.hitHook = (damage) => {
                    if (zombie.isEnraged) return false; // 狂暴后伤害直接进本体
                    zombie.paperHp -= damage;
                    // 被打表现：报纸抖一下、随血量变暗
                    this.tweens.add({ targets: paper, angle: { from: -6, to: 6 }, yoyo: true, duration: 60 });
                    paper.setFillStyle(0xfafafa, Math.max(0.35, zombie.paperHp / config.paperHp));
                    if (zombie.paperHp <= 0) {
                        this.enrage(zombie);
                    }
                    return true; // 报纸完全挡下这次伤害
                };

                // 每帧：让报纸跟随僵尸。速度合成由 update() 里统一的
                // getZombieSpeedMultiplier 处理（狂暴倍率只在狂暴态才 >1），
                // 因此这里不接管走/挡/啃逻辑，返回 false 走默认路径即可。
                zombie.abilityUpdate = (time, delta, blockingPlant) => {
                    if (zombie.paper && zombie.paper.active) {
                        zombie.paper.x = zombie.x - 22;
                        zombie.paper.y = zombie.y + 4;
                    }
                    return false;
                };
            },
            // 拉伴舞：进场后按节奏（有冷却）从自身前后召唤成组的伴舞僵尸，
            // 直到达到召唤上限。伴舞就是普通僵尸，走默认逻辑，不再挂能力。
            summon: (zombie, config) => {
                zombie.summonInterval = config.summonInterval;
                zombie.dancersPerSummon = config.dancersPerSummon;
                zombie.maxSummons = config.maxSummons;
                zombie.summonsDone = 0;
                // 首次召唤留一点进场缓冲，别一入场就铺开。
                zombie.nextSummonTime = 0;

                zombie.abilityUpdate = (time, delta, blockingPlant) => {
                    if (zombie.nextSummonTime === 0) {
                        zombie.nextSummonTime = time + zombie.summonInterval;
                    } else if (zombie.summonsDone < zombie.maxSummons && time > zombie.nextSummonTime) {
                        this.summonDancers(zombie);
                        zombie.summonsDone++;
                        zombie.nextSummonTime = time + zombie.summonInterval;
                    }
                    // 不接管走/挡/啃，舞者本体照默认逻辑推进。
                    return false;
                };
            }
            // 后续能力（dig）在此按同样的方式挂钩即可。
        };
    }

    // 从舞者前后各生成一只普通伴舞僵尸（成组、带节奏，由 abilityUpdate 控制冷却）。
    // 伴舞是纯 NORMAL 僵尸，不挂任何能力，走 update() 的默认走/挡/啃逻辑。
    summonDancers(dancer) {
        const data = ZOMBIES.NORMAL;
        // 在舞者前方(左)、后方(右)交替落点，避免一帧铺满同一处。
        const offsets = [-70, 70, -120, 120];
        for (let i = 0; i < dancer.dancersPerSummon; i++) {
            const x = dancer.x + offsets[i % offsets.length];
            this.spawnBackupDancer(data, dancer.row, x);
        }
        // 召唤表现：舞者身上一圈节奏光环。
        const ring = this.add.circle(dancer.x, dancer.y, 30, 0x9c27b0, 0.4);
        this.tweens.add({ targets: ring, scale: 2, alpha: 0, duration: 500, onComplete: () => ring.destroy() });
    }

    // 生成一只普通伴舞僵尸（无能力），复用与 spawnZombie 一致的属性初始化。
    spawnBackupDancer(data, row, x) {
        const y = this.startY + row * GRID.CELL_SIZE + GRID.CELL_SIZE / 2;
        const zombie = this.physics.add.sprite(x, y, 'normal');
        zombie.row = row;
        zombie.hp = data.hp;
        zombie.speed = data.speed;
        zombie.damage = data.damage;
        zombie.lastAttackTime = 0;
        zombie.isSlowed = false;
        zombie.isEnraged = false;
        this.zombies.add(zombie);

        // 出场表现：从地里冒出来。
        zombie.setScale(0).setAlpha(0.6);
        this.tweens.add({ targets: zombie, scale: 1, alpha: 1, duration: 300, ease: 'Back.out' });
    }

    // 一次性的普通→狂暴状态切换：撕报、变色、置狂暴位。加速由合成规则处理。
    enrage(zombie) {
        if (zombie.isEnraged) return;
        zombie.isEnraged = true;

        // 撕报表现：报纸飞散淡出后销毁。
        if (zombie.paper && zombie.paper.active) {
            const paper = zombie.paper;
            zombie.paper = null;
            this.impactEmitter.emitParticleAt(paper.x, paper.y, 12);
            this.tweens.add({
                targets: paper,
                y: paper.y - 40, angle: 160, alpha: 0, scaleX: 0.2,
                duration: 350, ease: 'Cubic.out',
                onComplete: () => paper.destroy()
            });
        }

        // 变色：进入狂暴色调（若正被冰冻减速，refreshZombieTint 会让减速色优先）。
        this.refreshZombieTint(zombie);
        this.tweens.add({ targets: zombie, scaleX: 1.1, scaleY: 1.1, yoyo: true, duration: 120 });
    }

    poleVault(zombie, plant) {
        zombie.isVaulting = true;
        zombie.hasVaulted = true;
        zombie.body.setVelocityX(0);

        // Land just past (to the left of) the plant, so it clears the block and
        // this plant can no longer be eaten by this zombie.
        const landX = plant.x - GRID.CELL_SIZE * 0.5;
        const baseY = zombie.y;

        // Pole visual: a stick that swings out and vanishes as the zombie launches.
        const pole = this.add.rectangle(zombie.x + 16, zombie.y + 10, 6, 72, 0xcaa472).setOrigin(0.5, 1);
        pole.setRotation(-0.15);
        this.tweens.add({
            targets: pole,
            rotation: -1.3,
            alpha: 0,
            duration: 480,
            ease: 'Cubic.in',
            onComplete: () => pole.destroy()
        });

        // Horizontal travel to the landing point.
        this.tweens.add({
            targets: zombie,
            x: landX,
            duration: 500,
            ease: 'Sine.inOut'
        });

        // Vertical arc: hop up and come back down to the row's baseline.
        this.tweens.add({
            targets: zombie,
            y: baseY - 90,
            duration: 250,
            yoyo: true,
            ease: 'Sine.out',
            onComplete: () => {
                zombie.y = baseY;
                zombie.isVaulting = false;
            }
        });
    }

    spawnZombie() {
        const types = Object.keys(ZOMBIES);
        const typeKey = Phaser.Math.RND.pick(types);
        const data = ZOMBIES[typeKey];

        const row = Phaser.Math.Between(0, GRID.ROWS - 1);
        const y = this.startY + row * GRID.CELL_SIZE + GRID.CELL_SIZE / 2;
        const zombie = this.physics.add.sprite(this.scale.width + 80, y, typeKey.toLowerCase());

        zombie.row = row;
        zombie.hp = data.hp;
        zombie.speed = data.speed;
        zombie.damage = data.damage;
        zombie.lastAttackTime = 0;
        zombie.isSlowed = false;
        zombie.isEnraged = false;

        // Wire this zombie's ability hook from the dispatch table, if it has one.
        // The installer gets the zombie plus its `abilityConfig` tunables from constants.
        if (data.ability && this.zombieAbilities[data.ability]) {
            this.zombieAbilities[data.ability](zombie, data.abilityConfig || {});
        }

        this.zombies.add(zombie);

        const alert = this.add.text(this.scale.width - 60, y, '🧟', { fontSize: '30px' }).setOrigin(0.5);
        this.tweens.add({ targets: alert, alpha: 0, y: y - 50, duration: 2000, onComplete: () => { if (alert.active) alert.destroy(); } });
    }

    handleBulletHit(bullet, zombie) {
        this.impactEmitter.emitParticleAt(bullet.x, bullet.y, 10);
        bullet.destroy();
        this.receiveHit(zombie, 20, bullet.isIce);
    }

    // Single hit-routing entry point for everything that damages a zombie.
    // Abilities may install `zombie.hitHook(damage)` to intercept damage before
    // it reaches the body hp (e.g. the newspaper's paper shield). The hook
    // returns true when it fully absorbs the hit. This is the shared受击入口
    // that later abilities (dancer/miner) plug into alongside `abilityUpdate`.
    receiveHit(zombie, damage, isIce) {
        // Status effects apply to the zombie regardless of what absorbs the damage,
        // so ice always slows even while the paper is still up.
        if (isIce) {
            zombie.isSlowed = true;
        }

        // Give an ability a chance to soak the damage first.
        if (zombie.hitHook && zombie.hitHook(damage)) {
            this.refreshZombieTint(zombie);
            return;
        }

        zombie.hp -= damage;

        // Hit flash, then fall back to the status-driven tint.
        if (!isIce) zombie.setTint(0xff6666);
        this.time.delayedCall(100, () => { if (zombie.active) this.refreshZombieTint(zombie); });
        this.refreshZombieTint(zombie);

        if (zombie.hp <= 0) {
            zombie.destroy();
        }
    }

    // Composable speed rule: rage and slow stack multiplicatively.
    // enraged (×rageSpeedMultiplier) × slowed/frozen (×0.5). An enraged zombie
    // hit by ice ends up at 2 × 0.5 = 1× — the slow visibly cancels the rage.
    getZombieSpeedMultiplier(zombie) {
        let mult = 1;
        if (zombie.isEnraged) mult *= (zombie.rageSpeedMultiplier || 1);
        if (zombie.isSlowed) mult *= 0.5;
        return mult;
    }

    // Single source of truth for status tint priority: slow(ice) > enraged > none.
    refreshZombieTint(zombie) {
        if (zombie.isSlowed) {
            zombie.setTint(0x00ffff);
        } else if (zombie.isEnraged) {
            zombie.setTint(0xff3333);
        } else {
            zombie.clearTint();
        }
    }

    winGame() {
        this.isWin = true;
        this.physics.pause();
        this.showFinalScreen('草坪保卫战胜利！', '#ffd700');
    }

    endGame() {
        this.gameOver = true;
        this.physics.pause();
        this.showFinalScreen('僵尸吃掉了你的脑子...', '#ff5555');
    }

    showFinalScreen(msg, color) {
        const { width, height } = this.scale;
        const overlay = this.add.graphics();
        overlay.fillGradientStyle(0x000000, 0x000000, 0x000000, 0x000000, 0.85);
        overlay.fillRect(0, 0, width, height);

        this.add.text(width / 2, height / 2 - 120, msg, {
            fontSize: '64px', fontFamily: 'ZCOOL KuaiLe', fill: color, stroke: '#000000', strokeThickness: 10
        }).setOrigin(0.5);

        const btn = this.add.container(width / 2, height / 2 + 100);
        const bg = this.add.graphics();
        bg.fillStyle(0x4caf50, 1);
        bg.fillRoundedRect(-160, -45, 320, 90, 25);

        const txt = this.add.text(0, 0, '再 来 一 局', { fontSize: '42px', fontFamily: 'ZCOOL KuaiLe', fill: '#ffffff' }).setOrigin(0.5);
        btn.add([bg, txt]);
        btn.setSize(320, 90);
        btn.setInteractive({ useHandCursor: true });

        btn.on('pointerover', () => { btn.setScale(1.1); });
        btn.on('pointerout', () => { btn.setScale(1); });

        btn.on('pointerdown', () => {
            this.scene.start('PlayScene');
            this.scene.get('UIScene').scene.restart();
        });
    }
}
