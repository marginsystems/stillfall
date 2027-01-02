# Blackbriar wolves

The two dens are on opposite forest paths. Each wolf patrols three points on its side, follows visible players within 14 m and stays within a 23 m hunting range of home. A bot needs to be closer to draw its attention. The Warden, shielded players and people who stepped away are safe.

A pounce starts within 1.45 m. The jump telegraphs a bite 0.61 s later. At contact the server checks the target, shield, angle, elevation, distance, walls and intact glass again. A bite costs at most eight health and leaves at least one. The wolf then breaks away for eight seconds. Held time, the Full Stop and the slower clock in a solo game affect pursuit and contact together.

Wolves have 44 health. A head hit doubles the damage. The animal's body uses seven capsules. A shot stops at whatever it reaches first, including a wolf between the shooter and a soldier. A wolf's death does not change the match score, streak or rank. A den can produce a new wolf after 45 seconds if no fighter is within 20 m.

## Motion

`src/view/wolves.ts` uses one mixer and skeleton per wolf. The model faces +Z and is scaled by 0.415 to put its standing ears about 1.11 m above the ground. Idle lasts 3.33 s, Walk 1.07 s, Gallop 0.57 s, Gallop_Jump 0.93 s and Death 1.07 s. The gait phase follows distance over the ground. The 1.27 m walk and 2.03 m gallop cycles are fits to the front and rear foot travel of the imported clips. The pounce and fall are sampled from the simulation clock. The map's directional probes, live sun and shadows light the coats, with the same soft contact shadow as soldiers.

## Online

The server owns movement, attacks, respawn and hit tests. Snapshot tail kind 2 carries one byte for the count and 19 bytes per wolf, in den order. A late join sees position, yaw, health, speed, bite progress, time and stride. The mirror interpolates on the fighter timeline and does no damage. A shot can look back through the same number of steps as a shot at another player. The reserved target id zero reports contact to the shooter's hit marker without giving the wolf a place on the leaderboard.

`node --test test/wolves.test.ts` exercises the encounter with and without cover, rank and round scoring, respawn and a late join.
