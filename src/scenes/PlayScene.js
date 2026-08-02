import Phaser from 'phaser';
import { COLORS, GRID, PLANTS, ZOMBIES, STATUS_EFFECTS } from '../constants';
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

        this.registerZombieAbilities();

        // Overlap detections
        this.physics.add.overlap(this.bullets, this.zombies, this.handleBulletHit, null, this);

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
                    this.applyStatusTint(zombie);
                } else {
                    zombie.body.setVelocityX(0);
                    return;
                }
            }

            // Handle slow expiry (ice pea slow is timed, not permanent)
            if (zombie.isSlowed && time > zombie.slowEndTime) {
                zombie.isSlowed = false;
                this.applyStatusTint(zombie);
            }

            // Ability hook: return true to override default movement/attack
            if (zombie.abilityUpdate && zombie.abilityUpdate(time, delta)) {
                return;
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

            if (blockingPlant) {
                zombie.body.setVelocityX(0);
                this.handleZombieAttack(zombie, blockingPlant, time);
            } else {
                const speedMult = zombie.isSlowed ? STATUS_EFFECTS.SLOW_MULT : 1;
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
                this.applyStatusTint(zombie);
            }
        }
    }

    registerZombieAbilities() {
        this.zombieAbilityTable = {
            jump: (zombie, data) => this.setupJumpAbility(zombie, data),
            rage: (zombie, data) => this.setupRageAbility(zombie, data)
        };
    }

    setupZombieAbility(zombie, data) {
        if (!data.ability) return;
        const setup = this.zombieAbilityTable[data.ability];
        if (setup) setup(zombie, data);
    }

    findBlockingPlant(zombie) {
        let found = null;
        this.plants.children.iterate(plant => {
            if (found) return;
            if (plant && plant.active && plant.row === zombie.row) {
                const dx = zombie.x - plant.x;
                if (dx > 0 && dx < 60) found = plant;
            }
        });
        return found;
    }

    applyStatusTint(zombie) {
        if (zombie.isFrozen) {
            zombie.setTint(STATUS_EFFECTS.TINT_SLOW);
        } else if (zombie.isRaging && zombie.isSlowed) {
            zombie.setTint(STATUS_EFFECTS.TINT_RAGE_SLOW);
        } else if (zombie.isRaging) {
            zombie.setTint(zombie.rageTint || STATUS_EFFECTS.TINT_RAGE);
        } else if (zombie.isSlowed) {
            zombie.setTint(STATUS_EFFECTS.TINT_SLOW);
        } else {
            zombie.clearTint();
        }
    }

    setupJumpAbility(zombie, data) {
        zombie.abilityState = { phase: 'idle', baseY: zombie.y };

        const pole = this.add.rectangle(zombie.x - 6, zombie.y - 8, 6, 60, 0x8d6e63);
        pole.setAngle(-20);
        pole.setDepth((zombie.depth || 0) + 1);
        zombie.pole = pole;
        zombie.once('destroy', () => {
            if (zombie.pole && zombie.pole.active) zombie.pole.destroy();
        });

        zombie.abilityUpdate = (time, delta) => {
            const st = zombie.abilityState;

            if (st.phase === 'idle') {
                if (zombie.pole && zombie.pole.active) {
                    zombie.pole.x = zombie.x - 6;
                    zombie.pole.y = zombie.y - 8;
                }

                const plant = this.findBlockingPlant(zombie);
                if (plant) {
                    st.phase = 'jumping';
                    st.startX = zombie.x;
                    st.targetX = plant.x - data.jumpDistance;
                    st.baseY = zombie.y;
                    st.elapsed = 0;
                    st.duration = data.jumpDuration;
                    st.height = data.jumpHeight;

                    if (zombie.pole && zombie.pole.active) {
                        this.tweens.add({
                            targets: zombie.pole,
                            alpha: 0,
                            angle: -60,
                            duration: 250,
                            onComplete: () => {
                                if (zombie.pole && zombie.pole.active) zombie.pole.destroy();
                                zombie.pole = null;
                            }
                        });
                    }
                    return true;
                }
                return false;
            }

            if (st.phase === 'jumping') {
                st.elapsed += delta;
                const t = Math.min(1, st.elapsed / st.duration);
                zombie.x = st.startX + (st.targetX - st.startX) * t;
                const arc = 4 * st.height * t * (1 - t);
                zombie.y = st.baseY - arc;
                if (zombie.body) zombie.body.setVelocityX(0);

                if (t >= 1) {
                    zombie.x = st.targetX;
                    zombie.y = st.baseY;
                    st.phase = 'done';
                }
                return true;
            }

            return false;
        };
    }

    setupRageAbility(zombie, data) {
        const st = {
            phase: 'idle',
            newspaperHp: data.newspaperHp,
            maxNewspaperHp: data.newspaperHp
        };
        zombie.abilityState = st;
        zombie.isRaging = false;
        zombie.rageTint = data.rageTint;

        const paper = this.add.sprite(zombie.x - 16, zombie.y - 4, 'newspaper_prop');
        paper.setScale(1.05);
        paper.setDepth((zombie.depth || 0) + 1);
        zombie.newspaper = paper;
        zombie.once('destroy', () => {
            if (zombie.newspaper && zombie.newspaper.active) zombie.newspaper.destroy();
        });

        const triggerRage = () => {
            st.phase = 'raging';
            zombie.isRaging = true;

            if (paper.active) {
                this.tweens.add({
                    targets: paper,
                    scaleX: 0.1,
                    scaleY: 0.1,
                    angle: 60,
                    alpha: 0,
                    x: paper.x - 20,
                    y: paper.y + 26,
                    duration: 300,
                    onComplete: () => {
                        if (paper.active) paper.destroy();
                        zombie.newspaper = null;
                    }
                });
            }

            this.applyStatusTint(zombie);
        };

        zombie.abilityUpdate = (time, delta) => {
            if (st.phase === 'idle') {
                if (paper.active) {
                    paper.x = zombie.x - 16;
                    paper.y = zombie.y - 4;
                }
                return false;
            }

            if (st.phase === 'raging') {
                const plant = this.findBlockingPlant(zombie);
                if (plant) {
                    zombie.body.setVelocityX(0);
                    this.handleZombieAttack(zombie, plant, time);
                } else {
                    const slowMult = zombie.isSlowed ? STATUS_EFFECTS.SLOW_MULT : 1;
                    zombie.body.setVelocityX(-zombie.speed * data.rageSpeedMult * slowMult);
                }
                return true;
            }

            return false;
        };

        zombie.onHit = (damage) => {
            if (st.phase === 'idle') {
                st.newspaperHp -= damage;
                const ratio = Math.max(0, st.newspaperHp / st.maxNewspaperHp);

                if (paper.active) {
                    paper.setScale(0.85 + ratio * 0.2);
                    paper.setAlpha(0.5 + ratio * 0.5);
                    paper.setTint(0x888888);
                    this.time.delayedCall(80, () => {
                        if (paper.active) paper.clearTint();
                    });
                }

                if (st.newspaperHp <= 0) {
                    triggerRage();
                }
                return 0;
            }
            return damage;
        };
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
        zombie.abilityKey = data.ability || null;
        zombie.abilityState = {};

        this.setupZombieAbility(zombie, data);

        this.zombies.add(zombie);

        const alert = this.add.text(this.scale.width - 60, y, '🧟', { fontSize: '30px' }).setOrigin(0.5);
        this.tweens.add({ targets: alert, alpha: 0, y: y - 50, duration: 2000, onComplete: () => { if (alert.active) alert.destroy(); } });
    }

    handleBulletHit(bullet, zombie) {
        this.impactEmitter.emitParticleAt(bullet.x, bullet.y, 10);

        if (bullet.isIce) {
            zombie.isSlowed = true;
            zombie.slowEndTime = this.time.now + STATUS_EFFECTS.SLOW_DURATION;
        }

        let damage = 20;
        if (zombie.onHit) {
            damage = zombie.onHit(damage, bullet);
        }

        bullet.destroy();

        if (damage > 0) {
            zombie.hp -= damage;
            zombie.setTint(STATUS_EFFECTS.TINT_HIT);
            this.time.delayedCall(100, () => {
                if (zombie.active) this.applyStatusTint(zombie);
            });

            if (zombie.hp <= 0) {
                zombie.destroy();
            }
        } else {
            this.applyStatusTint(zombie);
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
