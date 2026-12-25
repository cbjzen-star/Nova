--!nocheck
-- Nova Bridge — Roblox Studio <-> Nova
--
-- Installed by Nova's Roblox Studio plugin. Keep this file in your Roblox
-- Studio Plugins folder, then restart Studio. Nova must be running. This
-- script polls Nova for tool commands and reports the results back.
--
-- If the toolbar button stays inactive, enable:
--   Home -> Game Settings -> Security -> Allow HTTP Requests

local HttpService = game:GetService("HttpService")
local Selection = game:GetService("Selection")

local BASE_URL = "__BASE_URL__"
local TOKEN = "__TOKEN__"
local POLL_SECONDS = 1.1

local function log(...)
	print("[Nova]", ...)
end

local function helloNova()
	local body = HttpService:JSONEncode({
		key = TOKEN,
		place = { name = game.Name, placeId = game.PlaceId },
	})
	pcall(function()
		HttpService:PostAsync(BASE_URL .. "/hello", body, Enum.HttpContentType.ApplicationJson)
	end)
end

helloNova()

pcall(function()
	HttpService.HttpEnabled = true
end)

local toolbar = plugin:CreateToolbar("Nova")
local statusButton = toolbar:CreateButton("Nova", "Nova bridge - click to check the connection", "")

local function getPath(inst)
	if inst == nil or inst == game then
		return "/"
	end
	local parts = {}
	local current = inst
	while current ~= nil and current ~= game do
		table.insert(parts, 1, current.Name)
		current = current.Parent
	end
	return table.concat(parts, "/")
end

local function find(path)
	if path == nil or path == "" or path == "/" then
		return game
	end
	local current = game
	for segment in string.gmatch(path, "[^/]+") do
		local child = current:FindFirstChild(segment)
		if child == nil then
			error("no child named '" .. segment .. "' under " .. (current == game and "game" or current:GetFullName()))
		end
		current = child
	end
	return current
end

local function toVector3(value)
	if type(value) == "table" then
		return Vector3.new(tonumber(value[1]) or 0, tonumber(value[2]) or 0, tonumber(value[3]) or 0)
	end
	return value
end

local function toColor3(value)
	if type(value) == "table" then
		if #value >= 3 then
			return Color3.fromRGB(tonumber(value[1]) or 255, tonumber(value[2]) or 255, tonumber(value[3]) or 255)
		end
		if value.hex then
			return Color3.fromHex(value.hex)
		end
	elseif type(value) == "string" and string.sub(value, 1, 1) == "#" then
		return Color3.fromHex(value)
	end
	return value
end

local VECTOR_PROPS = { Position = true, Size = true, Orientation = true }
local COLOR_PROPS = { Color = true }
local ALLOWED_PROPS = {
	Name = true,
	Anchored = true,
	CanCollide = true,
	Transparency = true,
	Reflectance = true,
	Material = true,
	Position = true,
	Size = true,
	Orientation = true,
	Color = true,
	Locked = true,
	CastShadow = true,
	Shape = true,
	CanTouch = true,
	CanQuery = true,
	Value = true,
	Disabled = true,
	Enabled = true,
	Text = true,
	Brightness = true,
	Range = true,
	Intensity = true,
	Volume = true,
	Speed = true,
}

local function applyProps(inst, props)
	local applied, failed = {}, {}
	for key, value in pairs(props) do
		if ALLOWED_PROPS[key] then
			local ok, err = pcall(function()
				if VECTOR_PROPS[key] then
					inst[key] = toVector3(value)
				elseif COLOR_PROPS[key] then
					inst[key] = toColor3(value)
				elseif key == "Material" and type(value) == "string" then
					inst[key] = Enum.Material[value]
				else
					inst[key] = value
				end
			end)
			if ok then
				table.insert(applied, key)
			else
				table.insert(failed, key .. ": " .. tostring(err))
			end
		else
			table.insert(failed, key .. " (not allowed)")
		end
	end
	return applied, failed
end

local function describe(inst)
	local info = {
		name = inst.Name,
		className = inst.ClassName,
		path = getPath(inst),
	}
	if inst:IsA("BasePart") then
		info.position = { inst.Position.X, inst.Position.Y, inst.Position.Z }
		info.size = { inst.Size.X, inst.Size.Y, inst.Size.Z }
	end
	if inst:IsA("LuaSourceContainer") then
		info.sourceLines = select(2, inst.Source:gsub("\n", "\n")) + 1
	end
	info.children = {}
	for _, child in ipairs(inst:GetChildren()) do
		table.insert(info.children, child.Name .. " (" .. child.ClassName .. ")")
	end
	return info
end

local handlers = {}

handlers.ping = function()
	return { pong = true, place = game.Name, placeId = game.PlaceId, pluginVersion = "1.0.0" }
end

handlers.tree = function(args)
	local root = find(args.path or "/")
	local maxDepth = math.clamp(tonumber(args.depth) or 2, 1, 6)
	local lines = {}
	local function walk(inst, depth, prefix)
		if #lines >= 250 then
			return
		end
		table.insert(lines, prefix .. inst.Name .. "  [" .. inst.ClassName .. "]")
		if depth < maxDepth then
			for _, child in ipairs(inst:GetChildren()) do
				walk(child, depth + 1, prefix .. "  ")
			end
		end
	end
	walk(root, 1, "")
	return { path = getPath(root), lines = lines, truncated = #lines >= 250 }
end

handlers.get = function(args)
	return describe(find(args.path or "/"))
end

handlers.get_script = function(args)
	local inst = find(args.path or "")
	if not inst:IsA("LuaSourceContainer") then
		error("not a script: " .. getPath(inst))
	end
	local source = inst.Source or ""
	return {
		path = getPath(inst),
		className = inst.ClassName,
		name = inst.Name,
		source = string.sub(source, 1, 8000),
		truncated = #source > 8000,
		lines = select(2, source:gsub("\n", "\n")) + 1,
	}
end

handlers.create_part = function(args)
	local parent = find(args.parent or "Workspace")
	local inst = Instance.new(args.className or "Part")
	inst.Name = args.name or "NovaPart"
	inst.Anchored = args.anchored ~= false
	local applied, failed = applyProps(inst, {
		Size = args.size or { 4, 1, 2 },
		Position = args.position or { 0, 5, 0 },
	})
	if args.color then
		local ok = pcall(function()
			inst.Color = toColor3(args.color)
		end)
		if ok then
			table.insert(applied, "Color")
		else
			table.insert(failed, "Color")
		end
	end
	inst.Parent = parent
	return { path = getPath(inst), className = inst.ClassName, applied = applied, failed = failed }
end

handlers.set_properties = function(args)
	local inst = find(args.path or "")
	local props = args.properties or {}
	if type(props) ~= "table" then
		error("properties must be an object")
	end
	local applied, failed = applyProps(inst, props)
	return { path = getPath(inst), applied = applied, failed = failed }
end

handlers.create_script = function(args)
	local parent = find(args.parent or "Workspace")
	local kind = args.type or "Script"
	if kind ~= "Script" and kind ~= "LocalScript" and kind ~= "ModuleScript" then
		kind = "Script"
	end
	local inst = Instance.new(kind)
	inst.Name = args.name or "NovaScript"
	inst.Source = args.source or ""
	inst.Parent = parent
	return {
		path = getPath(inst),
		className = inst.ClassName,
		lines = select(2, inst.Source:gsub("\n", "\n")) + 1,
	}
end

handlers.delete = function(args)
	local inst = find(args.path or "")
	if inst == game then
		error("refusing to delete the DataModel root")
	end
	local path = getPath(inst)
	inst:Destroy()
	return { deleted = path }
end

handlers.select = function(args)
	local inst = find(args.path or "")
	Selection:Set({ inst })
	return { selected = getPath(inst) }
end

handlers.selection = function()
	local items = {}
	for _, inst in ipairs(Selection:Get()) do
		table.insert(items, { path = getPath(inst), className = inst.ClassName, name = inst.Name })
	end
	return { selection = items }
end

local function reply(id, ok, payload)
	local body = HttpService:JSONEncode({
		key = TOKEN,
		id = id,
		ok = ok,
		result = payload,
	})
	local sent, err = pcall(function()
		HttpService:PostAsync(BASE_URL .. "/result", body, Enum.HttpContentType.ApplicationJson)
	end)
	if not sent then
		log("could not send a result back to Nova: " .. tostring(err))
	end
end

local function handle(command)
	local handler = handlers[command.tool]
	if handler == nil then
		reply(command.id, false, "unknown tool: " .. tostring(command.tool))
		return
	end
	local ok, result = pcall(handler, command.args or {})
	if ok then
		reply(command.id, true, result)
	else
		reply(command.id, false, tostring(result))
	end
end

local function pollOnce()
	local ok, body = pcall(function()
		return HttpService:GetAsync(BASE_URL .. "/poll?key=" .. TOKEN, true)
	end)
	if not ok or body == nil then
		return false
	end
	local decoded, data = pcall(function()
		return HttpService:JSONDecode(body)
	end)
	if not decoded or type(data) ~= "table" then
		return false
	end
	if data.command then
		handle(data.command)
	end
	return true
end

task.spawn(function()
	local connected = false
	while true do
		local ok = pollOnce()
		if ok ~= connected then
			connected = ok
			statusButton:SetActive(connected)
			if connected then
				helloNova()
				log("connected to Nova at " .. BASE_URL)
			else
				log("Nova is not reachable at " .. BASE_URL .. " - is Nova running?")
			end
		end
		task.wait(POLL_SECONDS)
	end
end)

statusButton.Click:Connect(function()
	if pollOnce() then
		statusButton:SetActive(true)
		helloNova()
		log("Nova bridge is connected")
	else
		statusButton:SetActive(false)
		log("Nova is not reachable - start Nova and allow HTTP requests in Game Settings -> Security")
	end
end)
