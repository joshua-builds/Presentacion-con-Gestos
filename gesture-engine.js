class GestureEngine {
    constructor(videoElement, canvasElement, onGesture) {
        this.video = videoElement;
        this.canvas = canvasElement;
        this.ctx = this.canvas.getContext('2d');
        this.onGesture = onGesture;
        
        this.hands = new Hands({
            locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
        });

        this.hands.setOptions({
            maxNumHands: 2,
            modelComplexity: 1,
            minDetectionConfidence: 0.6,
            minTrackingConfidence: 0.6
        });

        this.hands.onResults(this.onResults.bind(this));

        this.camera = new Camera(this.video, {
            onFrame: async () => {
                await this.hands.send({ image: this.video });
            },
            width: 640,
            height: 480
        });

        // Gesture state
        this.lastHandX = null;
        this.swipeThreshold = 0.15;
        this.cooldown = false;
        this.pinchStartDist = null;
    }

    start() {
        this.camera.start();
    }

    stop() {
        this.camera.stop();
    }

    onResults(results) {
        this.ctx.save();
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        
        if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
            // Process all detected hands
            results.multiHandLandmarks.forEach((landmarks, index) => {
                // Draw landmarks in HUD
                drawConnectors(this.ctx, landmarks, HAND_CONNECTIONS, { 
                    color: index === 0 ? '#6366f1' : '#10b981', 
                    lineWidth: 2 
                });
                drawLandmarks(this.ctx, landmarks, { 
                    color: index === 0 ? '#34d399' : '#fbbf24', 
                    lineWidth: 1, 
                    radius: 2 
                });

                this.processGestures(landmarks);
            });
        } else {
            this.lastHandX = null;
            this.lastHandY = null;
            this.onGesture('lost', null);
        }
        this.ctx.restore();
    }

    processGestures(landmarks) {
        const thumbTip = landmarks[4];
        const fingerTips = [8, 12, 16, 20];
        const palm = landmarks[0];
        
        // 1. Pointer (Index finger)
        this.onGesture('pointer', { x: landmarks[8].x, y: landmarks[8].y });

        // 2. Open Hand (Expansion)
        // Check if all fingers are extended far from the palm
        const isOpenHand = fingerTips.every(i => {
            const d = Math.hypot(landmarks[i].x - palm.x, landmarks[i].y - palm.y);
            return d > 0.25;
        }) && Math.hypot(thumbTip.x - palm.x, thumbTip.y - palm.y) > 0.2;

        if (isOpenHand) {
            this.onGesture('open-hand', true);
        }

        // 3. "Touch/Grab" Gesture (Gathered fingers as in the user image)
        // Calculate the centroid of finger tips
        const centerX = fingerTips.reduce((s, i) => s + landmarks[i].x, 0) / 4;
        const centerY = fingerTips.reduce((s, i) => s + landmarks[i].y, 0) / 4;
        
        // Check if tips are close to each other (gathered)
        const isGathered = fingerTips.every(i => {
            const d = Math.hypot(landmarks[i].x - centerX, landmarks[i].y - centerY);
            return d < 0.08;
        });

        // "Touch" is when they are gathered AND somewhat close to the thumb
        const isTouching = isGathered && Math.hypot(centerX - thumbTip.x, centerY - thumbTip.y) < 0.12;

        if (isTouching) {
            this.onGesture('touch-drag', { x: centerX, y: centerY });
        } else {
            this.onGesture('touch-release', null);
            this.lastHandX = null;
            this.lastHandY = null;
        }

        // 4. Directional Swipes while Touching
        if (isTouching && !this.cooldown) {
            if (this.lastHandY !== null && this.lastHandX !== null) {
                const deltaY = centerY - this.lastHandY;
                const deltaX = centerX - this.lastHandX;

                // Priority: Horizontal vs Vertical
                if (Math.abs(deltaX) > Math.abs(deltaY)) {
                    if (deltaX > 0.15) { // Hand moved RIGHT in camera (Mirror means our LEFT)
                        this.triggerGesture('swipe-right');
                    } else if (deltaX < -0.15) {
                        this.triggerGesture('swipe-left');
                    }
                } else {
                    if (deltaY < -0.15) { // Hand moved UP
                        this.triggerGesture('swipe-up');
                    } else if (deltaY > 0.15) {
                        this.triggerGesture('swipe-down');
                    }
                }
            }
            this.lastHandY = centerY;
            this.lastHandX = centerX;
        }
    }

    triggerGesture(name) {
        this.cooldown = true;
        this.onGesture(name);
        setTimeout(() => {
            this.cooldown = false;
        }, 800); // 800ms cooldown for swipes
    }
}

window.GestureEngine = GestureEngine;
