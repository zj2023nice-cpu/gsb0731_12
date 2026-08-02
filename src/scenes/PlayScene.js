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

        this.zombieAbilities = this.createZombieAbilities();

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
                    this.refreshZombieTint(zombie);
                } else {
                    zombie.body.setVelocityX(0);
                    return;
                }
            }

            let blockingPlant = this.findBlockingPlant(zombie);

            // Per-frame ability hook. Returning true skips default move/attack.
            let skipDefault = false;
            if (zombie.abilityKey && this.zombieAbilities[zombie.abilityKey]) {
                skipDefault = !!this.zombieAbilities[zombie.abilityKey].update(
                    zombie, time, delta, { blockingPlant }
                );
            }

            if (!skipDefault) {
                if (blockingPlant) {
                    zombie.body.setVelocityX(0);
                    this.handleZombieAttack(zombie, blockingPlant, time);
                } else {
                    zombie.body.setVelocityX(-zombie.speed * this.getZombieSpeedMultiplier(zombie));
                }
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
                this.refreshZombieTint(zombie);
            }
        }
    }

    // Uses the exact same coordinate judgment as the original move/attack logic:
    // a plant in the same row, within 60px to the zombie's left, blocks it.
    findBlockingPlant(zombie) {
        let blockingPlant = null;
        this.plants.children.iterate(plant => {
            if (plant && plant.active && plant.row === zombie.row) {
                const dx = zombie.x - plant.x;
                if (dx > 0 && dx < 60) {
                    blockingPlant = plant;
                }
            }
        });
        return blockingPlant;
    }

    // Composite movement multiplier. We deliberately DO NOT overwrite zombie.speed.
    // Each source writes its own factor into zombie.speedMods (e.g. rage -> speedMods.rage),
    // and the scene multiplies them all together, then applies the global slow factor
    // (ice pea) on top. Freeze is handled earlier in update() by zeroing velocity and
    // returning early, so it is an absolute override that beats every multiplier.
    //
    // Ordering rule (documented for future abilities):
    //   freeze   > all multipliers (velocity forced to 0)
    //   slow     multiplies the final product (0.5)
    //   ability  multipliers compose multiplicatively among themselves
    getZombieSpeedMultiplier(zombie) {
        let mult = 1;
        if (zombie.speedMods) {
            for (const key in zombie.speedMods) {
                mult *= zombie.speedMods[key];
            }
        }
        if (zombie.isSlowed) mult *= 0.5;
        return mult;
    }

    // Re-apply the persistent status tint based on current flags. Hit flashes are
    // transient (cleared via delayedCall) and this function is what they fall back to.
    // Priority: slow (ice) > rage. Slow being visible over rage lets the player read
    // that a raging zombie has actually been slowed, even though both effects compose
    // in speed (2x rage * 0.5 slow = 1x base).
    refreshZombieTint(zombie) {
        if (zombie.isFrozen) {
            zombie.setTint(0x88ddff);
        } else if (zombie.isSlowed) {
            zombie.setTint(0x00ffff);
        } else if (zombie.isEnraged) {
            zombie.setTint(zombie.rageTint || 0xff5555);
        } else {
            zombie.clearTint();
        }
    }

    // Zombie ability dispatch table, keyed by the `ability` string in constants.ZOMBIES.
    // Each entry may expose:
    //   init(zombie)                              - called once when the zombie spawns
    //   update(zombie, time, delta, ctx)          - called every frame; return true to
    //                                               skip the default move/attack logic
    //   onHit(zombie, amount, bullet) -> number   - damage routing hook. Called on every
    //                                               bullet hit. Returns the damage that
    //                                               should pass through to the zombie's
    //                                               body HP. Return 0 to fully absorb it.
    //                                               Future abilities (summon/dig) should
    //                                               follow this same contract.
    createZombieAbilities() {
        return {
            jump: {
                init: (zombie) => {
                    zombie.abilityState = { hasJumped: false, isJumping: false };

                    // Visible pole carried in front of the zombie. It is a plain
                    // (non-physics) sprite that tracks the zombie each frame.
                    const pole = this.add.image(zombie.x - 18, zombie.y - 5, 'pole');
                    pole.setOrigin(0.5, 1);
                    pole.setAngle(-18);
                    pole.setDepth(zombie.depth + 1);
                    zombie.pole = pole;

                    // Keep the pole cleaned up if the zombie dies mid-approach.
                    zombie.once('destroy', () => {
                        if (zombie.pole && zombie.pole.active) zombie.pole.destroy();
                    });
                },
                update: (zombie, time, delta, ctx) => {
                    const state = zombie.abilityState;
                    if (!state) return false;

                    // Keep held pole attached while the zombie walks.
                    if (zombie.pole && zombie.pole.active && !state.isJumping) {
                        zombie.pole.x = zombie.x - 18;
                        zombie.pole.y = zombie.y - 5;
                    }

                    // Already used the vault, or mid-vault: act as a normal zombie.
                    if (state.hasJumped) return false;
                    if (state.isJumping) return true;

                    if (ctx.blockingPlant) {
                        state.isJumping = true;
                        zombie.body.setVelocityX(0);

                        // The pole is consumed by the vault: fade it out and drop it.
                        if (zombie.pole && zombie.pole.active) {
                            this.tweens.add({
                                targets: zombie.pole,
                                alpha: 0,
                                angle: zombie.pole.angle + 60,
                                y: zombie.pole.y + 30,
                                duration: 250,
                                onComplete: () => { if (zombie.pole && zombie.pole.active) zombie.pole.destroy(); }
                            });
                        }

                        // Leap over the blocking plant and land one cell behind it,
                        // then resume walking. The blocking plant is never attacked
                        // because default move/attack is skipped throughout the jump.
                        const landX = ctx.blockingPlant.x - GRID.CELL_SIZE;
                        const landY = zombie.y;
                        const peakY = landY - 90;

                        // Up-and-over: arc upward while crossing onto the plant cell.
                        this.tweens.add({
                            targets: zombie,
                            x: ctx.blockingPlant.x,
                            y: peakY,
                            duration: 300,
                            ease: 'Quad.out',
                            onComplete: () => {
                                if (!zombie.active) return;
                                // Descend into the cell behind the plant.
                                this.tweens.add({
                                    targets: zombie,
                                    x: landX,
                                    y: landY,
                                    duration: 280,
                                    ease: 'Quad.in',
                                    onComplete: () => {
                                        if (!zombie.active) return;
                                        zombie.x = landX;
                                        zombie.y = landY;
                                        state.isJumping = false;
                                        state.hasJumped = true;
                                    }
                                });
                            }
                        });

                        return true;
                    }

                    return false;
                }
            },
            rage: {
                // Newspaper is an independent HP carrier. While intact, every bullet
                // hits the paper first; only when the paper's HP hits 0 does the hit
                // that breaks it trigger the one-time rage state switch.
                init: (zombie) => {
                    const data = ZOMBIES.NEWSPAPER;
                    zombie.abilityState = {
                        enraged: false,
                        paperHp: data.newspaperHp,
                        paperMaxHp: data.newspaperHp
                    };
                    zombie.rageTint = data.rageTint;
                    zombie.speedMods = zombie.speedMods || {};

                    // Held newspaper, in front of the zombie, non-physical.
                    const paper = this.add.image(zombie.x - 20, zombie.y - 18, 'newspaper');
                    paper.setDepth(zombie.depth + 1);
                    zombie.paper = paper;

                    zombie.once('destroy', () => {
                        if (zombie.paper && zombie.paper.active) zombie.paper.destroy();
                    });
                },
                update: (zombie, time, delta) => {
                    const state = zombie.abilityState;
                    if (!state) return false;

                    // Keep the paper glued to the zombie while it is still held.
                    if (zombie.paper && zombie.paper.active && !state.enraged) {
                        zombie.paper.x = zombie.x - 20;
                        zombie.paper.y = zombie.y - 18;
                        // Newspaper crumples / darkens as it takes damage, giving the
                        // player visible feedback that the paper is absorbing hits.
                        const ratio = Math.max(0, state.paperHp / state.paperMaxHp);
                        zombie.paper.setScale(0.85 + 0.15 * ratio, 1);
                        zombie.paper.setAlpha(0.6 + 0.4 * ratio);
                    }

                    // Rage state does not alter movement pathing; it only contributes
                    // its speed multiplier via speedMods, which the scene composes with
                    // slow/freeze. So we never skip default move/attack.
                    return false;
                },
                onHit: (zombie, amount, bullet) => {
                    const state = zombie.abilityState;
                    if (!state || state.enraged) {
                        // Already raging: bullets go straight to the body, no absorption.
                        return amount;
                    }

                    // Paper absorbs this hit.
                    state.paperHp -= amount;

                    // Small feedback flash on the paper itself.
                    if (zombie.paper && zombie.paper.active) {
                        zombie.paper.setTint(0xffffff);
                        this.time.delayedCall(60, () => {
                            if (zombie.paper && zombie.paper.active) zombie.paper.clearTint();
                        });
                    }

                    if (state.paperHp <= 0) {
                        // One-time state switch: tear paper, change tint, apply speed.
                        zombie.abilityState.enraged = true;
                        zombie.isEnraged = true;
                        zombie.speedMods.rage = ZOMBIES.NEWSPAPER.rageSpeedMult;

                        this.tearNewspaper(zombie);
                        this.refreshZombieTint(zombie);
                    }

                    // While the paper exists (including the hit that breaks it), the
                    // zombie body itself takes zero damage from bullets.
                    return 0;
                }
            },
            summon: {
                // The dancer periodically calls in backup dancers (plain NORMAL
                // zombies, no ability) from in front and behind, on the same row.
                init: (zombie) => {
                    const data = ZOMBIES.DANCING;
                    zombie.abilityState = {
                        nextSummonTime: 0,
                        backups: [],
                        interval: data.summonInterval,
                        max: data.summonMax,
                        offsetX: data.summonOffsetX
                    };
                },
                update: (zombie, time, delta, ctx) => {
                    const state = zombie.abilityState;
                    if (!state) return false;

                    // Prune backups that have died or left the field.
                    state.backups = state.backups.filter(b => b.active && b.x > this.startX - 80);

                    // Gentle bop so the lead dancer reads as the rhythm source.
                    const baseY = this.startY + zombie.row * GRID.CELL_SIZE + GRID.CELL_SIZE / 2;
                    zombie.y = baseY + Math.sin(time / 200) * 3;

                    if (time < state.nextSummonTime) return false;
                    if (state.backups.length >= state.max) return false;

                    state.nextSummonTime = time + state.interval;

                    // One dancer from in front (left) and one from behind (right),
                    // clamped to the visible field.
                    const row = zombie.row;
                    const y = baseY;
                    const spots = [
                        zombie.x - state.offsetX,
                        zombie.x + state.offsetX
                    ];

                    spots.forEach(sx => {
                        if (state.backups.length >= state.max) return;
                        const x = Phaser.Math.Clamp(sx, this.startX, this.scale.width - 80);
                        const backup = this.createZombie('NORMAL', x, y, { row, useAbility: false });
                        backup.setScale(0).setAlpha(0);
                        this.tweens.add({
                            targets: backup,
                            scale: 1,
                            alpha: 1,
                            duration: 300,
                            ease: 'Back.out'
                        });
                        backup.isBackupDancer = true;
                        backup.leader = zombie;
                        state.backups.push(backup);
                    });

                    return false;
                }
            }
            // dig hook will be added here against the same table.
        };
    }

    // Rage transition visual: split the held paper into two halves that flutter apart
    // and fade, then remove the original. Pure presentation, doesn't touch HP or speed.
    tearNewspaper(zombie) {
        if (!zombie.paper || !zombie.paper.active) return;

        const px = zombie.paper.x;
        const py = zombie.paper.y;
        zombie.paper.destroy();
        zombie.paper = null;

        const left = this.add.image(px - 10, py, 'newspaper_left').setDepth(zombie.depth + 2);
        const right = this.add.image(px + 10, py, 'newspaper_right').setDepth(zombie.depth + 2);

        this.tweens.add({
            targets: left,
            x: px - 40,
            y: py + 30,
            angle: -45,
            alpha: 0,
            duration: 500,
            ease: 'Quad.in',
            onComplete: () => { if (left.active) left.destroy(); }
        });
        this.tweens.add({
            targets: right,
            x: px + 40,
            y: py + 30,
            angle: 45,
            alpha: 0,
            duration: 500,
            ease: 'Quad.in',
            onComplete: () => { if (right.active) right.destroy(); }
        });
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

        const row = Phaser.Math.Between(0, GRID.ROWS - 1);
        const y = this.startY + row * GRID.CELL_SIZE + GRID.CELL_SIZE / 2;
        const zombie = this.createZombie(typeKey, this.scale.width + 80, y, { row });

        const alert = this.add.text(this.scale.width - 60, y, '🧟', { fontSize: '30px' }).setOrigin(0.5);
        this.tweens.add({ targets: alert, alpha: 0, y: y - 50, duration: 2000, onComplete: () => { if (alert.active) alert.destroy(); } });
    }

    // Shared zombie factory. Used by both the wave spawner and abilities that
    // create zombies (e.g. DANCING summons backup dancers). Pass useAbility=false
    // to spawn a plain zombie that runs default logic without an ability hook.
    createZombie(typeKey, x, y, opts = {}) {
        const data = ZOMBIES[typeKey];
        const useAbility = opts.useAbility !== false;

        const zombie = this.physics.add.sprite(x, y, typeKey.toLowerCase());

        zombie.row = opts.row != null
            ? opts.row
            : Math.round((y - this.startY - GRID.CELL_SIZE / 2) / GRID.CELL_SIZE);
        zombie.hp = data.hp;
        zombie.speed = data.speed;
        zombie.damage = data.damage;
        zombie.lastAttackTime = 0;
        zombie.isSlowed = false;
        zombie.isEnraged = false;
        zombie.speedMods = {};

        zombie.abilityKey = useAbility && data.ability ? data.ability : null;
        if (zombie.abilityKey && this.zombieAbilities[zombie.abilityKey]) {
            this.zombieAbilities[zombie.abilityKey].init(zombie);
        }

        this.zombies.add(zombie);
        return zombie;
    }

    handleBulletHit(bullet, zombie) {
        this.impactEmitter.emitParticleAt(bullet.x, bullet.y, 10);

        const baseDamage = 20;

        // Ice pea applies the slow status regardless of whether the damage itself
        // is absorbed by an ability (e.g. the newspaper), so the player's control
        // still lands. Slow is composable with rage via speedMods + the 0.5 factor.
        if (bullet.isIce) {
            zombie.isSlowed = true;
        }

        // Damage routing: if the zombie has an ability with onHit, let it decide how
        // much damage reaches the body. Newspaper absorbs it while intact; future
        // abilities (summon/dig) follow the same contract. Default is full pass-through.
        let bodyDamage = baseDamage;
        if (zombie.abilityKey && this.zombieAbilities[zombie.abilityKey]
                && typeof this.zombieAbilities[zombie.abilityKey].onHit === 'function') {
            bodyDamage = this.zombieAbilities[zombie.abilityKey].onHit(zombie, baseDamage, bullet) ?? baseDamage;
        }

        bullet.destroy();

        if (bodyDamage > 0) {
            zombie.hp -= bodyDamage;

            // Non-ice hits that actually connect with the body give a red hit flash;
            // otherwise we keep the persistent status tint (slow/rage/frozen).
            if (!bullet.isIce) {
                zombie.setTint(0xff6666);
                this.time.delayedCall(100, () => {
                    if (zombie.active) this.refreshZombieTint(zombie);
                });
            }
        }

        if (bullet.isIce || bodyDamage <= 0) {
            // Reassert the persistent status tint (cyan for slow, rage red, etc.).
            this.refreshZombieTint(zombie);
        }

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
