import Phaser from 'phaser';
import { COLORS, GRID, PLANTS, ZOMBIES, ABILITIES } from '../constants';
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

        this.createParticles();

        // 僵尸能力分发表：键对应 constants.ZOMBIES 中的 ability 字段
        this.zombieAbilities = this.createZombieAbilities();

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

            // 能力钩子：每帧都会跑到；返回 true 表示本帧移动/攻击由能力接管
            const abilityHandled = zombie.abilityUpdate
                ? zombie.abilityUpdate(time, delta, blockingPlant)
                : false;

            if (abilityHandled) {
                // 能力接管中（如撑杆跳腾空），跳过基础移动/攻击
            } else if (blockingPlant) {
                zombie.body.setVelocityX(0);
                this.handleZombieAttack(zombie, blockingPlant, time);
            } else {
                // 移速合成规则：基础速度（constants 定义，不覆盖）× 狂暴倍率 × 减速系数。
                // 寒冰减速（×0.5）与狂暴倍率（rageSpeedMult，如 ×3）按乘法叠加，两者独立生效、
                // 互不取消——狂暴僵尸中寒冰弹后以 1.5 倍原速移动，减速消退后恢复全速狂暴；
                // 冰冻（isFrozen）优先级最高，期间完全定身（上方已 return）。
                const speedMult = (zombie.isSlowed ? 0.5 : 1) * (zombie.rageSpeedMult || 1);
                zombie.body.setVelocityX(-zombie.speed * speedMult);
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

    // 僵尸能力分发表。每只带能力的僵尸按 ZOMBIES[type].ability 字符串键查表，数值取 ABILITIES 同名键。
    // 统一口径（后续 summon、dig 照此对齐，三只一种写法）：
    //   onSpawn(scene, zombie)                生成时初始化一次性状态/挂件；
    //   update(scene, zombie, time, delta, blockingPlant)  每帧经 zombie.abilityUpdate 调用，
    //                                         返回 true 表示本帧移动/攻击由能力接管，基础逻辑跳过；
    //   onHit(scene, zombie, bullet, damage)  受击分流入口，经 zombie.abilityOnHit 调用，
    //                                         返回 true 表示伤害被能力吸收，不再扣本体 hp。
    // 状态切换只做一次（如普通→狂暴）：切换那一刻把表现、色调、倍率全部备妥，
    // 之后每帧 update 只在新状态里跑，不做重复判定。
    createZombieAbilities() {
        const JUMP = ABILITIES.JUMP;
        const RAGE = ABILITIES.RAGE;
        return {
            // 撑杆僵尸：碰到第一株植物时起跳，越过该植物落到其后方继续走，杆子消失
            jump: {
                onSpawn: (scene, zombie) => {
                    zombie.hasJumped = false;
                    zombie.isJumping = false;
                    const pole = scene.add.rectangle(zombie.x - 18, zombie.y - 10, 6, 95, JUMP.POLE_COLOR);
                    zombie.pole = pole;
                    zombie.once('destroy', () => { if (pole.active) pole.destroy(); });
                },
                update: (scene, zombie, time, delta, blockingPlant) => {
                    if (zombie.pole && zombie.pole.active && !zombie.isJumping) {
                        zombie.pole.setPosition(zombie.x - 18, zombie.y - 10);
                    }

                    if (zombie.hasJumped || zombie.isJumping || !blockingPlant) {
                        return zombie.isJumping;
                    }

                    zombie.isJumping = true;
                    zombie.hasJumped = true;
                    zombie.body.setVelocityX(0);

                    // 杆子消失表现
                    if (zombie.pole && zombie.pole.active) {
                        scene.tweens.add({
                            targets: zombie.pole,
                            alpha: 0,
                            angle: -80,
                            duration: JUMP.POLE_FADE,
                            onComplete: () => { if (zombie.pole && zombie.pole.active) zombie.pole.destroy(); }
                        });
                    }

                    // 越过该植物落到其后方（左侧），落点使该植物不再处于它的啃食范围
                    const landX = blockingPlant.x - GRID.CELL_SIZE * JUMP.LAND_CELLS;
                    scene.tweens.add({
                        targets: zombie,
                        x: landX,
                        duration: JUMP.DURATION,
                        ease: 'Linear',
                        onComplete: () => { if (zombie.active) zombie.isJumping = false; }
                    });
                    scene.tweens.add({
                        targets: zombie,
                        y: zombie.y - JUMP.RISE,
                        duration: JUMP.DURATION / 2,
                        ease: 'Quad.out',
                        yoyo: true
                    });

                    return true;
                }
            },
            // 读报僵尸：报纸是独立血条的挂件，先于本体承伤；
            // 报纸血量掉光那一刻一次性完成撕报、变色、提速，之后每帧只在狂暴态里跑
            rage: {
                onSpawn: (scene, zombie) => {
                    zombie.newspaperHp = RAGE.NEWSPAPER_HP;
                    zombie.isEnraged = false;
                    zombie.rageSpeedMult = 1;
                    const paper = scene.add.rectangle(zombie.x - 22, zombie.y + 5, 28, 22, 0xfffde7).setAngle(-12);
                    zombie.paper = paper;
                    zombie.once('destroy', () => { if (paper.active) paper.destroy(); });
                },
                // 受击分流：报纸未破时伤害全部打在报纸上；打爆那一刻完成狂暴切换。
                // 注意：寒冰弹的减速在分流前已施加（寒气透报），这里只分流伤害。
                onHit: (scene, zombie, bullet, damage) => {
                    if (zombie.isEnraged) return false; // 报纸已破，伤害落到本体

                    zombie.newspaperHp -= damage;
                    if (zombie.paper && zombie.paper.active) {
                        // 报纸挨打闪烁
                        scene.tweens.add({ targets: zombie.paper, alpha: 0.4, duration: 60, yoyo: true });
                    }

                    if (zombie.newspaperHp > 0) return true;

                    // 一次性状态切换：撕报、变色、提速同刻备妥
                    zombie.isEnraged = true;
                    zombie.rageSpeedMult = RAGE.SPEED_MULT;
                    if (zombie.paper && zombie.paper.active) {
                        scene.tweens.add({
                            targets: zombie.paper,
                            alpha: 0,
                            y: zombie.paper.y + 40,
                            angle: 70,
                            duration: RAGE.TEAR_FADE,
                            onComplete: () => { if (zombie.paper && zombie.paper.active) zombie.paper.destroy(); }
                        });
                    }
                    if (!zombie.isSlowed && !zombie.isFrozen) zombie.setTint(RAGE.TINT);
                    return true;
                },
                update: (scene, zombie) => {
                    if (zombie.paper && zombie.paper.active && !zombie.isEnraged) {
                        zombie.paper.setPosition(zombie.x - 22, zombie.y + 5);
                    }
                    if (zombie.isEnraged && !zombie.isSlowed && !zombie.isFrozen) {
                        // 子弹命中会清 tint，狂暴态每帧补回（冰冻/减速色优先）
                        zombie.setTint(RAGE.TINT);
                    }
                    return false;
                }
            }
        };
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

        // 按 ZOMBIES 定义里的 ability 字符串键查能力分发表，挂上每帧能力钩子
        zombie.ability = data.ability || null;
        const abilityDef = zombie.ability ? this.zombieAbilities[zombie.ability] : null;
        if (abilityDef) {
            if (abilityDef.onSpawn) abilityDef.onSpawn(this, zombie);
            if (abilityDef.update) {
                zombie.abilityUpdate = (time, delta, blockingPlant) =>
                    abilityDef.update(this, zombie, time, delta, blockingPlant);
            }
            if (abilityDef.onHit) {
                zombie.abilityOnHit = (bullet, damage) =>
                    abilityDef.onHit(this, zombie, bullet, damage);
            }
        }

        this.zombies.add(zombie);

        const alert = this.add.text(this.scale.width - 60, y, '🧟', { fontSize: '30px' }).setOrigin(0.5);
        this.tweens.add({ targets: alert, alpha: 0, y: y - 50, duration: 2000, onComplete: () => { if (alert.active) alert.destroy(); } });
    }

    handleBulletHit(bullet, zombie) {
        this.impactEmitter.emitParticleAt(bullet.x, bullet.y, 10);

        if (bullet.isIce) {
            zombie.isSlowed = true;
            zombie.setTint(0x00ffff);
            // reset slow after some time if not hit again is not implemented but can be
        }

        bullet.destroy();

        // 受击分流入口：能力层先截获伤害（如读报僵尸的报纸挡子弹），
        // 返回 true 表示伤害已被能力吸收，不再扣本体 hp
        if (zombie.abilityOnHit && zombie.abilityOnHit(bullet, 20)) return;

        zombie.hp -= 20;
        if (!bullet.isIce) zombie.setTint(0xff6666);
        this.time.delayedCall(100, () => { if (zombie.active && !zombie.isSlowed) zombie.clearTint(); });

        if (zombie.hp <= 0) {
            zombie.destroy();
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
