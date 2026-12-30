// Read only the active Codex composer's activity header through macOS AX.
// The only text returned is the leaf of that header. No screen capture, UI
// actions, clipboard, typed input or traversal of embedded browser documents.
#import <Cocoa/Cocoa.h>
#import <ApplicationServices/ApplicationServices.h>
#import <CommonCrypto/CommonDigest.h>

static id attr(id node, NSString *key) {
    if (!node) return nil;
    CFTypeRef value = NULL;
    AXUIElementCopyAttributeValue((__bridge AXUIElementRef)node, (__bridge CFStringRef)key, &value);
    return CFBridgingRelease(value);
}
static NSArray *children(id node) { return attr(node, @"AXChildren") ?: @[]; }
static BOOL role(id node, NSString *r) { return [attr(node, @"AXRole") isEqual:r]; }
static BOOL has(id node, NSString *token) { return [attr(node, @"AXDOMClassList") containsObject:token]; }
static CGRect frame(id node) {
    CGRect rect = CGRectZero;
    id f = attr(node, @"AXFrame");
    if (f) AXValueGetValue((__bridge AXValueRef)f, kAXValueCGRectType, &rect);
    return rect;
}
static NSString *digest(NSString *value) {
    if (![value isKindOfClass:NSString.class] || !value.length || value.length > 4096) return @"";
    NSData *data = [value dataUsingEncoding:NSUTF8StringEncoding];
    unsigned char bytes[CC_SHA256_DIGEST_LENGTH];
    CC_SHA256(data.bytes, (CC_LONG)data.length, bytes);
    NSMutableString *s = [NSMutableString string];
    for (unsigned i=0; i<sizeof(bytes); i++) [s appendFormat:@"%02x", bytes[i]];
    return s;
}
static id findGroup(id parent, NSString *token, int depth, int *budget) {
    if (!depth || --*budget < 0) return nil;
    for (id n in children(parent)) {
        if (!role(n, @"AXGroup")) continue;
        if (has(n, token)) return n;
        if (CGRectGetWidth(frame(n)) < 270 || has(n, @"thread-scroll-container")) continue;
        id found = findGroup(n, token, depth-1, budget);
        if (found) return found;
    }
    return nil;
}
static id browser(id win) {
    id node = win;
    for (int i=0; node && i<14; i++) {
        if (role(node, @"AXWebArea")) return node;
        node = children(node).firstObject;
    }
    return nil;
}
static BOOL running(id composer) {
    NSArray *parts = children(composer);
    return role(parts.firstObject, @"AXTextArea") && has(parts.firstObject, @"ProseMirror")
        && role(parts.lastObject, @"AXButton") && [@[@"Stop", @"Stop generating", @"עצור", @"עצירה"] containsObject:attr(parts.lastObject, @"AXTitle") ?: @""];
}
static NSDictionary *readCaption(NSDictionary *config) {
    if (!AXIsProcessTrusted()) return @{@"state":@"permission"};
    NSRunningApplication *app = NSWorkspace.sharedWorkspace.frontmostApplication;
    if (![app.bundleIdentifier isEqual:@"com.openai.codex"]) return @{@"state":@"background"};
    id ax = CFBridgingRelease(AXUIElementCreateApplication(app.processIdentifier));
    AXUIElementSetMessagingTimeout((__bridge AXUIElementRef)ax, .18);
    id win = attr(ax, @"AXFocusedWindow"), web = browser(win);
    if (![digest(attr(web, @"AXTitle")) isEqual:config[@"title"]]) return @{@"state":@"window"};
    int budget = 70;
    id scroll = findGroup(web, @"thread-scroll-container", 24, &budget);
    NSArray *panes = children(scroll);
    if (panes.count < 2) return @{@"state":@"layout"};
    id composer = nil;
    {
        id n = panes.lastObject;
        for (int i=0; n && i<10; i++) {
            NSArray *parts = children(n);
            if (role(parts.firstObject, @"AXTextArea")) { composer = n; break; }
            n = parts.lastObject;
        }
    }
    if (!running(composer)) return @{@"state":@"idle"};
    id list = panes.firstObject;
    for (int i=0; i<6 && children(list).count == 1; i++) list = children(list).firstObject;
    NSArray *rows = children(list);
    id header = rows.lastObject;
    if (!has(header, @"group/activity-header")) return @{@"state":@"waiting"};
    // Check a recent public assistant paragraph locally. Never use a user
    // message, a tool body, the editor, or a title by itself as identity.
    BOOL matched = NO;
    for (NSInteger i=(NSInteger)rows.count-2; i>=0 && i>=(NSInteger)rows.count-14; i--) {
        id n = rows[i];
        if (has(n, @"bg-user-message")) break;
        if (!has(n, @"markdown-prose-text")) continue;
        NSArray *body = children(n);
        if (body.count != 1 || !role(body.firstObject, @"AXStaticText")) continue;
        matched = [config[@"anchors"] containsObject:digest(attr(body.firstObject, @"AXValue"))];
        if (matched) break;
    }
    if (!matched) return @{@"state":@"anchor"};
    CGRect a = frame(header), b = frame(composer), w = frame(win);
    CGFloat gap = CGRectGetMinY(b) - CGRectGetMaxY(a);
    if (CGRectIsEmpty(a) || CGRectIsEmpty(b) || !CGRectContainsRect(w,a) || gap < 0 || gap > 150
            || CGRectGetMidX(a)<CGRectGetMinX(b)-16 || CGRectGetMidX(a)>CGRectGetMaxX(b)+16)
        return @{@"state":@"offscreen"};
    NSArray *items = children(header);
    if (items.count!=2 || !role(items.firstObject, @"AXButton")) return @{@"state":@"layout"};
    id node = items.lastObject;
    for (int i=0; i<5 && role(node, @"AXGroup"); i++) {
        NSArray *parts = children(node);
        if (parts.count!=1) return @{@"state":@"transition"};
        node = parts.firstObject;
    }
    if (!role(node, @"AXStaticText") || !CGRectIntersectsRect(frame(node),a)) return @{@"state":@"layout"};
    NSString *text = attr(node, @"AXValue");
    if (![text isKindOfClass:NSString.class] || text.length>180 || !text.length ||
        [text rangeOfCharacterFromSet:NSCharacterSet.newlineCharacterSet].location!=NSNotFound)
        return @{@"state":@"waiting"};
    if (!app.active || ![attr(ax, @"AXFocusedWindow") isEqual:win] || !running(composer)
            || ![children(list).lastObject isEqual:header] || ![digest(attr(web, @"AXTitle")) isEqual:config[@"title"]])
        return @{@"state":@"transition"};
    return @{@"state":@"live", @"text":text};
}
int main(void) {
    @autoreleasepool {
        NSData *data = [NSFileHandle.fileHandleWithStandardInput readDataToEndOfFile];
        NSDictionary *input = [NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
        if (![input isKindOfClass:NSDictionary.class]) return 1;
        NSData *result = [NSJSONSerialization dataWithJSONObject:readCaption(input) options:0 error:nil];
        [NSFileHandle.fileHandleWithStandardOutput writeData:result];
    }
    return 0;
}
