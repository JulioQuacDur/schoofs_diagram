let nodeMap = {};
let activeNodes = [];
let activeEdges = [];
let currentFocusId = null;

let startPositions = {};
let targetPositions = {};
let animReqId = null;

// Presentation & Layout Configuration
const CONFIG = {
    maxLevels: 2,         // Number of prerequisite levels
    levelGap: 200,        // Vertical distance between levels
    minNodeWidth: 220,    // Base minimum node width
    maxNodeWidth: 340,    // Upper bound for wide screen nodes
    nodeHeight: 85,       // Node height
    minSiblingGap: 40,    // Minimum horizontal spacing between siblings
    topPadding: 120       // Initial top vertical offset
};

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

async function initApp() {
    try {
        const response = await fetch('data.json');
        const rawData = await response.json();
        
        buildGraphData(rawData);

        resizeCanvas();
        
        if (rawData.length > 0) {
            // Use the unique 'id' field for tracking the focused node
            currentFocusId = "schoofs_algorithm";
            computeMultiLevelLayout(currentFocusId);
            activeNodes = JSON.parse(JSON.stringify(targetPositions));
            updateSidebar(nodeMap[currentFocusId]);
            draw();
        }
        
        window.addEventListener('resize', handleResize);
        canvas.addEventListener('click', handleCanvasClick);
    } catch (err) {
        console.error('Failed loading data.json:', err);
    }
}

function buildGraphData(rawData) {
    nodeMap = {};
    
    // Index nodes by unique 'id'
    rawData.forEach(node => {
        nodeMap[node.id] = { ...node, dependents: [] };
    });

    // Build reverse lookup (dependents) using node IDs
    rawData.forEach(node => {
        const deps = node.dependencies || {};
        Object.keys(deps).forEach(depId => {
            if (nodeMap[depId]) {
                nodeMap[depId].dependents.push({
                    id: node.id,
                    priority: deps[depId]
                });
            }
        });
    });
}

function computeMultiLevelLayout(focusId) {
    targetPositions = [];
    activeEdges = [];
    
    const levels = {};
    const visited = new Set();

    function traverse(nodeId, depth) {
        if (depth >= CONFIG.maxLevels || !nodeMap[nodeId] || visited.has(nodeId)) return;
        
        visited.add(nodeId);
        if (!levels[depth]) levels[depth] = [];
        if (!levels[depth].includes(nodeId)) {
            levels[depth].push(nodeId);
        }

        const deps = Object.keys(nodeMap[nodeId].dependencies || {});
        deps.forEach(depId => {
            if (nodeMap[depId]) {
                activeEdges.push({ from: nodeId, to: depId });
                traverse(depId, depth + 1);
            }
        });
    }

    traverse(focusId, 0);

    // Canvas bounds calculation
    const sidebar = document.querySelector('.sidebar');
    const sidebarWidth = sidebar ? sidebar.getBoundingClientRect().width : 0;
    const logicalWidth = window.innerWidth - sidebarWidth;
    const canvasCenterX = logicalWidth / 2;

    Object.keys(levels).forEach(levelStr => {
        const level = parseInt(levelStr, 10);
        const nodeIds = levels[level];
        const totalCount = nodeIds.length;

        const dynamicNodeWidth = Math.min(
            CONFIG.maxNodeWidth,
            Math.max(CONFIG.minNodeWidth, (logicalWidth - 120) / Math.max(totalCount, 1) - CONFIG.minSiblingGap)
        );
        const dynamicGap = Math.max(CONFIG.minSiblingGap, (logicalWidth - (dynamicNodeWidth * totalCount)) / (totalCount + 1));

        let totalRowWidth = (totalCount * dynamicNodeWidth) + ((totalCount - 1) * dynamicGap);
        let startX = canvasCenterX - totalRowWidth / 2;
        const y = CONFIG.topPadding + (level * CONFIG.levelGap);

        nodeIds.forEach((id, idx) => {
            const node = nodeMap[id];
            const isFocus = (id === focusId);

            const w = isFocus ? dynamicNodeWidth * 1.15 : dynamicNodeWidth;
            const h = isFocus ? CONFIG.nodeHeight * 1.15 : CONFIG.nodeHeight;

            const posX = startX + idx * (dynamicNodeWidth + dynamicGap) - (isFocus ? (w - dynamicNodeWidth) / 2 : 0);

            targetPositions.push({
                id: id,
                name: node ? (node.name || node.id) : id, // Store title for display
                type: node ? node.type : 'default',
                x: posX,
                y: y,
                w: w,
                h: h,
                level: level,
                opacity: 1
            });
        });
    });
}

function getNodeOverflow(nodeId, visibleNodeIds) {
    const node = nodeMap[nodeId];
    if (!node) return { hasMoreAbove: false, hasMoreBelow: false };

    const activeNode = activeNodes.find(n => n.id === nodeId);
    if (!activeNode) return { hasMoreAbove: false, hasMoreBelow: false };

    const maxVisibleLevel = Math.max(...activeNodes.map(n => n.level || 0), 0);

    const hasMoreAbove = (activeNode.level === 0) && 
          node.dependents.some(dep => !visibleNodeIds.has(dep.id));

    const depKeys = Object.keys(node.dependencies || {});
    const hasMoreBelow = (activeNode.level === maxVisibleLevel) && 
          depKeys.some(depId => !visibleNodeIds.has(depId));

    return { hasMoreAbove, hasMoreBelow };
}

function focusNode(id, animate = true) {
    if (!nodeMap[id] || id === currentFocusId) return;

    currentFocusId = id;
    updateSidebar(nodeMap[id]);

    if (!animate) {
        computeMultiLevelLayout(id);
        activeNodes = JSON.parse(JSON.stringify(targetPositions));
        draw();
        return;
    }

    startPositions = {};
    activeNodes.forEach(node => {
        startPositions[node.id] = { ...node };
    });

    computeMultiLevelLayout(id);
    startTransitionAnimation();
}

function startTransitionAnimation() {
    if (animReqId) cancelAnimationFrame(animReqId);

    let step = 0;
    const totalSteps = 22;

    function animate() {
        step++;
        const progress = step / totalSteps;
        const ease = 1 - Math.pow(1 - progress, 3);

        const currentFrameNodes = [];

        targetPositions.forEach(target => {
            const start = startPositions[target.id];

            if (start) {
                currentFrameNodes.push({
                    id: target.id,
                    name: target.name,
                    type: target.type,
                    level: target.level,
                    x: start.x + (target.x - start.x) * ease,
                    y: start.y + (target.y - start.y) * ease,
                    w: start.w + (target.w - start.w) * ease,
                    h: start.h + (target.h - start.h) * ease,
                    opacity: 1
                });
            } else {
                currentFrameNodes.push({
                    id: target.id,
                    name: target.name,
                    type: target.type,
                    level: target.level,
                    x: target.x,
                    y: target.y + (1 - ease) * 30,
                    w: target.w,
                    h: target.h,
                    opacity: ease
                });
            }
        });

        activeNodes = currentFrameNodes;
        draw();

        if (step < totalSteps) {
            animReqId = requestAnimationFrame(animate);
        }
    }

    animate();
}

function updateSidebar(node) {
    if (!node) return;
    
    // Use 'name' for the sidebar display title
    const titleEl = document.getElementById('nodeTitle');
    if (titleEl) titleEl.innerText = node.name || node.id;
    
    const descEl = document.getElementById('nodeDesc');
    if (descEl) descEl.innerText = node.description || '';

    const typeLabel = document.getElementById('nodeType');
    if (typeLabel) {
        typeLabel.innerText = node.type || '';
        typeLabel.className = `type-label ${node.type || ''}`;
    }

    // Populate lists using IDs internally, showing Names in the list items
    populateList('dependsOnList', Object.keys(node.dependencies || {}), depId => focusNode(depId, true));
    populateList('dependedByList', (node.dependents || []).map(d => d.id), depId => focusNode(depId, true));

    if (window.MathJax && descEl) {
        MathJax.typesetClear([descEl]);      // Remove any previous rendering
        MathJax.typesetPromise([descEl]);    // Typeset only the description
    }
}

function populateList(elementId, itemIds, onClick) {
    const listEl = document.getElementById(elementId);
    if (!listEl) return;
    listEl.innerHTML = '';

    if (!itemIds || itemIds.length === 0) {
        listEl.innerHTML = '<li class="empty-item">None</li>';
        return;
    }

    itemIds.forEach(id => {
        const targetNode = nodeMap[id];
        const displayName = targetNode ? (targetNode.name || id) : id;

        const li = document.createElement('li');
        li.innerHTML = `<b>${displayName}</b>`;
        li.onclick = () => onClick(id);
        listEl.appendChild(li);
    });
}

function handleResize() {
    if (animReqId) cancelAnimationFrame(animReqId);
    resizeCanvas();
}

function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    const sidebar = document.querySelector('.sidebar');
    const sidebarWidth = sidebar ? sidebar.getBoundingClientRect().width : 0;
    
    const displayWidth = Math.max(300, window.innerWidth - sidebarWidth);
    const displayHeight = window.innerHeight;

    canvas.width = displayWidth * dpr;
    canvas.height = displayHeight * dpr;
    canvas.style.width = `${displayWidth}px`;
    canvas.style.height = `${displayHeight}px`;

    ctx.scale(dpr, dpr);

    if (currentFocusId) {
        computeMultiLevelLayout(currentFocusId);
        activeNodes = JSON.parse(JSON.stringify(targetPositions));
    }
    draw();
}

function drawArrow(ctx, fromX, fromY, toX, toY, color = '#94a3b8', headLength = 10, strokeWidth = 2.5) {
    const angle = Math.atan2(toY - fromY, toX - fromX);

    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = strokeWidth;

    ctx.beginPath();
    ctx.moveTo(fromX, fromY);
    ctx.lineTo(toX, toY);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(toX, toY);
    ctx.lineTo(
        toX - headLength * Math.cos(angle - Math.PI / 6),
        toY - headLength * Math.sin(angle - Math.PI / 6)
    );
    ctx.lineTo(
        toX - headLength * Math.cos(angle + Math.PI / 6),
        toY - headLength * Math.sin(angle + Math.PI / 6)
    );
    ctx.closePath();
    ctx.fill();

    ctx.restore();
}

function drawOverflowIndicators(ctx, node, overflow) {
    const cx = node.x + node.w / 2;
    const lineLength = 26;

    ctx.save();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;

    if (overflow.hasMoreAbove) {
        const startY = node.y;
        const endY = node.y - lineLength;

        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(cx, startY);
        ctx.lineTo(cx, endY);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(cx, endY, 9, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#64748b';
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#334155';
        ctx.font = 'bold 13px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('+', cx, endY);
    }

    if (overflow.hasMoreBelow) {
        const startY = node.y + node.h;
        const endY = node.y + node.h + lineLength;

        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(cx, startY);
        ctx.lineTo(cx, endY);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(cx, endY, 9, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#64748b';
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#334155';
        ctx.font = 'bold 13px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('+', cx, endY);
    }

    ctx.restore();
}

function roundRect(ctx, x, y, width, height, radius, fillStyle, strokeStyle, opacity = 1, lineWidth = 2) {
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + width - radius, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
    ctx.lineTo(x + width, y + height - radius);
    ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    ctx.lineTo(x + radius, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();

    ctx.fillStyle = fillStyle;
    ctx.fill();
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = strokeStyle;
    ctx.stroke();
    ctx.restore();
}

function truncateText(ctx, text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let truncated = text;
    while (truncated.length > 0 && ctx.measureText(truncated + '…').width > maxWidth) {
        truncated = truncated.slice(0, -1);
    }
    return truncated + '…';
}

function draw() {
    const sidebar = document.querySelector('.sidebar');
    const sidebarWidth = sidebar ? sidebar.getBoundingClientRect().width : 0;
    const logicalWidth = window.innerWidth - sidebarWidth;
    const logicalHeight = window.innerHeight;

    ctx.clearRect(0, 0, logicalWidth, logicalHeight);

    const visibleIds = new Set(activeNodes.map(n => n.id));

    // 1. Draw connecting arrows
    activeEdges.forEach(edge => {
        const parent = activeNodes.find(n => n.id === edge.from);
        const child = activeNodes.find(n => n.id === edge.to);

        if (parent && child) {
            const startX = parent.x + parent.w / 2;
            const startY = parent.y + parent.h;
            const endX = child.x + child.w / 2;
            const endY = child.y;

            drawArrow(ctx, startX, startY, endX, endY, '#94a3b8', 10, 2.5);
        }
    });

    // 2. Render overflow indicators (+)
    activeNodes.forEach(node => {
        const overflow = getNodeOverflow(node.id, visibleIds);
        drawOverflowIndicators(ctx, node, overflow);
    });

    // 3. Render node cards
    activeNodes.forEach(node => {
        const isMain = node.id === currentFocusId;
        const isDef = (node.type || '').toLowerCase().includes('def');
        
        const strokeColor = isMain && isDef 
              ? '#b91c1c'  // darker pastel red for main + definition
              : isMain 
              ? '#60a5fa'  // soft blue
              : isDef 
              ? '#f87171'  // soft red
              : '#94a3b8';  // soft slate gray

        const fillColor = isMain && isDef
              ? '#fee2e2'  // light red fill
              : isMain
              ? '#dbeafe'  // light blue fill
              : '#ffffff';
        const borderWidth = isMain ? 3.5 : 2;

        roundRect(
            ctx,
            node.x,
            node.y,
            node.w,
            node.h,
            12,
            fillColor,
            strokeColor,
            node.opacity || 1,
            borderWidth
        );

        ctx.save();
        ctx.globalAlpha = node.opacity || 1;
        ctx.fillStyle = isMain ? '#1e3a8a' : '#0f172a';
        ctx.font = isMain ? '600 18px system-ui, sans-serif' : '500 15px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // Print the 'name' title inside the card instead of 'id'
        const labelToDraw = node.name || node.id;
        const safeLabel = truncateText(ctx, labelToDraw, node.w - 24);
        ctx.fillText(safeLabel, node.x + node.w / 2, node.y + node.h / 2);
        ctx.restore();
    });
}

function handleCanvasClick(e) {
    const rect = canvas.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    activeNodes.forEach(node => {
        if (
            clickX >= node.x &&
                clickX <= node.x + node.w &&
                clickY >= node.y &&
                clickY <= node.y + node.h
        ) {
            focusNode(node.id, true);
        }
    });
}

window.onload = initApp;
