// =====================================================================
//  cs2ware loader — GUI
//  Gamesense-inspired dark theme with a custom title bar, owner-drawn
//  controls, HWID-bound authentication and a launch button for the
//  cheat binary sitting next to this executable.
// =====================================================================
#define WIN32_LEAN_AND_MEAN

#include "loader_core.hpp"
#include <shellapi.h>
#include <commctrl.h>
#include <dwmapi.h>
#include <windowsx.h>
#include <thread>
#include <atomic>
#include <mutex>

#pragma comment(lib, "winhttp.lib")
#pragma comment(lib, "iphlpapi.lib")
#pragma comment(lib, "advapi32.lib")
#pragma comment(lib, "crypt32.lib")
#pragma comment(lib, "shell32.lib")
#pragma comment(lib, "user32.lib")
#pragma comment(lib, "gdi32.lib")
#pragma comment(lib, "comctl32.lib")
#pragma comment(lib, "dwmapi.lib")

using namespace Loader;

// ─── theme (matches src\menu_style.hpp) ──────────────────────────────
namespace Theme
{
    constexpr COLORREF bg          = RGB(0x0b, 0x0b, 0x0f);
    constexpr COLORREF bgAlt       = RGB(0x14, 0x14, 0x1b);
    constexpr COLORREF surface     = RGB(0x1b, 0x1b, 0x24);
    constexpr COLORREF surfaceHi   = RGB(0x22, 0x22, 0x2e);
    constexpr COLORREF border      = RGB(0x2a, 0x2a, 0x36);
    constexpr COLORREF borderHi    = RGB(0x3a, 0x3a, 0x48);
    constexpr COLORREF text        = RGB(0xe6, 0xe6, 0xea);
    constexpr COLORREF textMuted   = RGB(0x80, 0x80, 0x8a);
    constexpr COLORREF textDim     = RGB(0x55, 0x55, 0x60);
    constexpr COLORREF accent      = RGB(0xdc, 0xc8, 0x8c);
    constexpr COLORREF accentHover = RGB(0xf1, 0xde, 0x9a);
    constexpr COLORREF accent2     = RGB(0xb8, 0x9c, 0x5a);
    constexpr COLORREF good        = RGB(0x4a, 0xde, 0x80);
    constexpr COLORREF danger      = RGB(0xff, 0x4d, 0x5a);
}

// ─── layout ──────────────────────────────────────────────────────────
constexpr int kWinW       = 420;
constexpr int kWinH       = 500;
constexpr int kTitleH     = 34;
constexpr int kFooterH    = 28;
constexpr int kPad        = 24;
constexpr int kInputH     = 30;
constexpr int kButtonH    = 34;

// ─── control ids ─────────────────────────────────────────────────────
enum {
    IDC_EDIT_USER  = 1001,
    IDC_EDIT_PASS  = 1002,
    IDC_BTN_ACTION = 1003,
    IDC_BTN_LOGOUT = 1004,
    IDC_BTN_CLOSE  = 1005,
};

// ─── app state ───────────────────────────────────────────────────────
enum class State {
    Booting,         // checking saved session
    NeedLogin,       // show username/password form
    Authing,         // POST in flight
    Authed,          // licence valid, ready to launch
    AuthFailed,      // last login attempt failed
};

struct AppState {
    std::atomic<State> state { State::Booting };
    std::string hwid;
    std::string token;
    std::string username;
    std::string errorMsg;
    std::string licensePlan;
    std::string licenseExpires;
    std::string licenseCode;
    bool        licenseLifetime = false;
    std::string launchStatus;
    std::mutex  mu;
};

static AppState       g_app;
static HWND           g_hWnd       = nullptr;
static HWND           g_hEditUser  = nullptr;
static HWND           g_hEditPass  = nullptr;
static HWND           g_hBtnAct    = nullptr;
static HWND           g_hBtnLogout = nullptr;
static HFONT          g_fontBody   = nullptr;
static HFONT          g_fontMono   = nullptr;
static HFONT          g_fontTitle  = nullptr;
static HFONT          g_fontLabel  = nullptr;
static HBRUSH         g_brBg       = nullptr;
static HBRUSH         g_brBgAlt    = nullptr;
static HBRUSH         g_brSurface  = nullptr;
static bool           g_closeHover = false;

// Background thread posts this to the UI thread to switch state.
static const UINT WM_APP_STATE = WM_APP + 1;

// =====================================================================
//  small gdi helpers
// =====================================================================
static void FillRect(HDC dc, int x, int y, int w, int h, COLORREF c)
{
    HBRUSH b = CreateSolidBrush(c);
    RECT r = { x, y, x + w, y + h };
    ::FillRect(dc, &r, b);
    DeleteObject(b);
}
static void StrokeRect(HDC dc, int x, int y, int w, int h, COLORREF c)
{
    HPEN pen = CreatePen(PS_SOLID, 1, c);
    HPEN old = (HPEN)SelectObject(dc, pen);
    HBRUSH nb = (HBRUSH)GetStockObject(NULL_BRUSH);
    HBRUSH ob = (HBRUSH)SelectObject(dc, nb);
    Rectangle(dc, x, y, x + w, y + h);
    SelectObject(dc, ob);
    SelectObject(dc, old);
    DeleteObject(pen);
}
static void DrawTextA(HDC dc, const char* s, int x, int y, HFONT font,
                      COLORREF col, UINT align = DT_LEFT)
{
    if (!s || !*s) return;
    HFONT old = (HFONT)SelectObject(dc, font);
    SetBkMode(dc, TRANSPARENT);
    SetTextColor(dc, col);
    RECT r = { x, y, x + 2000, y + 2000 };
    ::DrawTextA(dc, s, -1, &r, align | DT_NOCLIP | DT_SINGLELINE);
    SelectObject(dc, old);
}
static SIZE MeasureA(HDC dc, const char* s, HFONT font)
{
    SIZE sz{}; if (!s) return sz;
    HFONT old = (HFONT)SelectObject(dc, font);
    GetTextExtentPoint32A(dc, s, (int)strlen(s), &sz);
    SelectObject(dc, old);
    return sz;
}

static HFONT MakeFont(int h, int weight, const wchar_t* face)
{
    return CreateFontW(h, 0, 0, 0, weight, FALSE, FALSE, FALSE,
                       DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS,
                       CLEARTYPE_QUALITY, DEFAULT_PITCH | FF_DONTCARE, face);
}

// =====================================================================
//  edit control subclass  (dark background + accent caret)
// =====================================================================
static WNDPROC g_oldEditProc = nullptr;

static LRESULT CALLBACK EditSubclass(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp)
{
    switch (msg) {
    case WM_SETFOCUS: {
        LRESULT r = CallWindowProc(g_oldEditProc, hwnd, msg, wp, lp);
        InvalidateRect(g_hWnd, nullptr, FALSE);
        return r;
    }
    case WM_KILLFOCUS: {
        LRESULT r = CallWindowProc(g_oldEditProc, hwnd, msg, wp, lp);
        InvalidateRect(g_hWnd, nullptr, FALSE);
        return r;
    }
    case WM_CHAR:
        if (wp == VK_RETURN) {
            SendMessage(g_hWnd, WM_COMMAND, MAKEWPARAM(IDC_BTN_ACTION, BN_CLICKED),
                        (LPARAM)g_hBtnAct);
            return 0;
        }
        if (wp == VK_TAB) {
            HWND next = (hwnd == g_hEditUser) ? g_hEditPass : g_hEditUser;
            SetFocus(next);
            return 0;
        }
        break;
    }
    return CallWindowProc(g_oldEditProc, hwnd, msg, wp, lp);
}

// =====================================================================
//  auth worker thread
// =====================================================================
static void PostState(State s) { PostMessage(g_hWnd, WM_APP_STATE, (WPARAM)s, 0); }

static void WorkerValidate()
{
    std::string tok;
    {
        std::lock_guard<std::mutex> lk(g_app.mu);
        tok = g_app.token;
    }
    std::string body = "{\"hwid\":\"" + JsonEscape(g_app.hwid) + "\"}";
    auto r = HttpPostJson(L"/api/loader/validate", body, tok);

    std::lock_guard<std::mutex> lk(g_app.mu);
    if (r.status == 200) {
        g_app.username        = JsonFindString(r.body, "username");
        g_app.licensePlan     = JsonFindString(r.body, "plan");
        g_app.licenseCode     = JsonFindString(r.body, "key_code");
        g_app.licenseExpires  = JsonFindString(r.body, "expires_at");
        g_app.licenseLifetime = g_app.licenseExpires.empty();
        g_app.errorMsg.clear();
        PostState(State::Authed);
    } else {
        WipeSessionToken();
        g_app.token.clear();
        g_app.errorMsg = JsonFindString(r.body, "error");
        if (g_app.errorMsg.empty()) g_app.errorMsg = "session invalid";
        PostState(State::NeedLogin);
    }
}

static void WorkerLogin(std::string user, std::string pass)
{
    std::string body =
        "{\"username\":\"" + JsonEscape(user) +
       "\",\"password\":\"" + JsonEscape(pass) +
       "\",\"hwid\":\""     + JsonEscape(g_app.hwid) + "\"}";

    auto r = HttpPostJson(L"/api/loader/login", body);

    std::lock_guard<std::mutex> lk(g_app.mu);
    if (r.status == 200) {
        g_app.token           = JsonFindString(r.body, "token");
        g_app.username        = user;
        g_app.licensePlan     = JsonFindString(r.body, "plan");
        g_app.licenseCode     = JsonFindString(r.body, "key_code");
        g_app.licenseExpires  = JsonFindString(r.body, "expires_at");
        g_app.licenseLifetime = g_app.licenseExpires.empty();
        g_app.errorMsg.clear();
        if (!g_app.token.empty()) SaveSessionToken(g_app.token);
        PostState(State::Authed);
    } else {
        g_app.errorMsg = JsonFindString(r.body, "error");
        if (g_app.errorMsg.empty()) g_app.errorMsg = "login failed";
        PostState(State::AuthFailed);
    }
}

// =====================================================================
//  cheat launcher
// =====================================================================
static bool LaunchCheat(std::string& errOut)
{
    std::wstring dir  = ExeDir();
    std::wstring path = dir + L"\\" + kCheatExe;

    if (GetFileAttributesW(path.c_str()) == INVALID_FILE_ATTRIBUTES) {
        errOut = "cs2ware_external.exe not found next to loader";
        return false;
    }

    // Launch with the cheat's own folder as the working directory so it
    // can find any configs it writes next to itself.
    SHELLEXECUTEINFOW sei = { sizeof(sei) };
    sei.cbSize      = sizeof(sei);
    sei.fMask       = SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC;
    sei.lpFile      = path.c_str();
    sei.lpDirectory = dir.c_str();
    sei.nShow       = SW_SHOWNORMAL;
    if (!ShellExecuteExW(&sei) || !sei.hProcess) {
        char buf[128]; sprintf(buf, "launch failed (error %lu)", GetLastError());
        errOut = buf;
        return false;
    }

    // Give the child 500 ms to stay alive. If it dies instantly the user
    // would never see why, so surface the exit code here.
    DWORD wait = WaitForSingleObject(sei.hProcess, 500);
    if (wait == WAIT_OBJECT_0) {
        DWORD ec = 0; GetExitCodeProcess(sei.hProcess, &ec);
        char buf[160]; sprintf(buf,
            "cheat exited immediately (code 0x%lx). is cs2 running?", ec);
        errOut = buf;
        CloseHandle(sei.hProcess);
        return false;
    }
    CloseHandle(sei.hProcess);
    return true;
}

// =====================================================================
//  layout / rendering
// =====================================================================
static void RepositionControls()
{
    State s = g_app.state.load();

    int bodyY = kTitleH + 1;

    if (s == State::NeedLogin || s == State::Authing || s == State::AuthFailed)
    {
        // user + pass + action button
        int y = bodyY + 130;                           // leave room for the header
        int w = kWinW - 2 * kPad;

        MoveWindow(g_hEditUser, kPad, y,      w, kInputH, TRUE);
        y += kInputH + 22;                             // label above input
        MoveWindow(g_hEditPass, kPad, y,      w, kInputH, TRUE);
        y += kInputH + 24;
        MoveWindow(g_hBtnAct,   kPad, y,      w, kButtonH, TRUE);

        ShowWindow(g_hEditUser, SW_SHOW);
        ShowWindow(g_hEditPass, SW_SHOW);
        ShowWindow(g_hBtnAct,   SW_SHOW);
        ShowWindow(g_hBtnLogout, SW_HIDE);
    }
    else if (s == State::Authed)
    {
        ShowWindow(g_hEditUser, SW_HIDE);
        ShowWindow(g_hEditPass, SW_HIDE);

        int y = bodyY + kPad + 220;
        int w = kWinW - 2 * kPad;

        MoveWindow(g_hBtnAct,    kPad, y,           w, kButtonH, TRUE);
        MoveWindow(g_hBtnLogout, kPad, y + kButtonH + 8,
                                                   w, kButtonH - 6, TRUE);

        ShowWindow(g_hBtnAct,    SW_SHOW);
        ShowWindow(g_hBtnLogout, SW_SHOW);
    }
    else // Booting
    {
        ShowWindow(g_hEditUser, SW_HIDE);
        ShowWindow(g_hEditPass, SW_HIDE);
        ShowWindow(g_hBtnAct,   SW_HIDE);
        ShowWindow(g_hBtnLogout,SW_HIDE);
    }
}

static void UpdateButtonLabel()
{
    State s = g_app.state.load();
    switch (s) {
    case State::NeedLogin:   SetWindowTextA(g_hBtnAct, "sign in");          break;
    case State::Authing:     SetWindowTextA(g_hBtnAct, "signing in...");     break;
    case State::AuthFailed:  SetWindowTextA(g_hBtnAct, "try again");         break;
    case State::Authed:      SetWindowTextA(g_hBtnAct, "launch cs2ware");    break;
    default:                 SetWindowTextA(g_hBtnAct, "");                  break;
    }
    SetWindowTextA(g_hBtnLogout, "sign out of this machine");
}

// ---- owner-draw the primary button (gamesense cream accent) -------
static void DrawPrimaryButton(LPDRAWITEMSTRUCT di)
{
    bool hover   = (di->itemState & ODS_HOTLIGHT) != 0
                || (di->itemState & ODS_FOCUS)    != 0;
    bool pressed = (di->itemState & ODS_SELECTED) != 0;
    bool disabled= (di->itemState & ODS_DISABLED) != 0;

    COLORREF fill   = disabled ? Theme::surface
                    : pressed  ? RGB(0xc0, 0xaf, 0x7c)
                    : hover    ? Theme::accentHover
                               : Theme::accent;
    COLORREF text   = disabled ? Theme::textDim : RGB(0x10, 0x10, 0x14);
    RECT r = di->rcItem;
    HDC dc = di->hDC;

    HBRUSH b = CreateSolidBrush(fill);
    FillRect(dc, &r, b);
    DeleteObject(b);

    StrokeRect(dc, r.left, r.top, r.right - r.left, r.bottom - r.top,
               disabled ? Theme::border : Theme::accent2);

    char text_buf[128] = {0};
    GetWindowTextA(di->hwndItem, text_buf, sizeof(text_buf));

    HFONT old = (HFONT)SelectObject(dc, g_fontBody);
    SetBkMode(dc, TRANSPARENT);
    SetTextColor(dc, text);
    ::DrawTextA(dc, text_buf, -1, &r,
               DT_CENTER | DT_VCENTER | DT_SINGLELINE);
    SelectObject(dc, old);
}

static void DrawSecondaryButton(LPDRAWITEMSTRUCT di)
{
    bool hover   = (di->itemState & ODS_HOTLIGHT) != 0;
    bool pressed = (di->itemState & ODS_SELECTED) != 0;
    RECT r = di->rcItem;
    HDC dc = di->hDC;

    COLORREF fill = pressed ? Theme::bgAlt : (hover ? Theme::surfaceHi : Theme::surface);
    HBRUSH b = CreateSolidBrush(fill);
    FillRect(dc, &r, b);
    DeleteObject(b);
    StrokeRect(dc, r.left, r.top, r.right - r.left, r.bottom - r.top,
               hover ? Theme::borderHi : Theme::border);

    char text_buf[128] = {0};
    GetWindowTextA(di->hwndItem, text_buf, sizeof(text_buf));

    HFONT old = (HFONT)SelectObject(dc, g_fontBody);
    SetBkMode(dc, TRANSPARENT);
    SetTextColor(dc, Theme::textMuted);
    ::DrawTextA(dc, text_buf, -1, &r,
               DT_CENTER | DT_VCENTER | DT_SINGLELINE);
    SelectObject(dc, old);
}

// ---- WM_PAINT: title bar, header, labels, footer ------------------
static void PaintWindow(HWND hwnd)
{
    PAINTSTRUCT ps;
    HDC real = BeginPaint(hwnd, &ps);
    RECT rc; GetClientRect(hwnd, &rc);

    // double buffer
    HDC dc = CreateCompatibleDC(real);
    HBITMAP bmp = CreateCompatibleBitmap(real, rc.right, rc.bottom);
    HGDIOBJ oldBmp = SelectObject(dc, bmp);

    // background
    FillRect(dc, 0, 0, rc.right, rc.bottom, Theme::bg);

    // ── title bar ──
    FillRect(dc, 0, 0, rc.right, kTitleH, Theme::bgAlt);
    FillRect(dc, 0, kTitleH, rc.right, 1, Theme::border);

    // logo square
    FillRect(dc, 12, (kTitleH - 10) / 2, 10, 10, Theme::accent);
    DrawTextA(dc, "cs2ware loader", 30, 9, g_fontTitle, Theme::text);
    DrawTextA(dc, "v1.0", rc.right - 70, 11, g_fontLabel, Theme::textDim);

    // close button
    int cx = rc.right - kTitleH, cy = 0;
    if (g_closeHover)
        FillRect(dc, cx, cy, kTitleH, kTitleH, RGB(0x5a, 0x18, 0x1e));
    HPEN pen = CreatePen(PS_SOLID, 1,
                         g_closeHover ? RGB(0xff, 0xff, 0xff) : Theme::textMuted);
    HPEN op  = (HPEN)SelectObject(dc, pen);
    int m = 12;
    MoveToEx(dc, cx + m,          cy + m,          nullptr);
    LineTo  (dc, cx + kTitleH - m,cy + kTitleH - m);
    MoveToEx(dc, cx + kTitleH - m,cy + m,          nullptr);
    LineTo  (dc, cx + m,          cy + kTitleH - m);
    SelectObject(dc, op);
    DeleteObject(pen);

    // ── body ──
    int bodyY = kTitleH + 1;
    int x = kPad;
    int y = bodyY + kPad;

    State s = g_app.state.load();

    if (s == State::Booting) {
        DrawTextA(dc, "restoring session...", x, y + 160, g_fontBody, Theme::textMuted);
    }
    else if (s == State::NeedLogin || s == State::Authing || s == State::AuthFailed) {
        // headline
        DrawTextA(dc, "welcome back",            x, y,      g_fontTitle, Theme::text);
        DrawTextA(dc, "sign in to launch the cheat. your session stays",
                                                  x, y + 30, g_fontBody, Theme::textMuted);
        DrawTextA(dc, "on this machine until you sign out.",
                                                  x, y + 48, g_fontBody, Theme::textMuted);

        // input labels
        DrawTextA(dc, "username",  x, y + 96,  g_fontLabel, Theme::textMuted);
        DrawTextA(dc, "password",  x, y + 96 + kInputH + 22, g_fontLabel, Theme::textMuted);

        // error toast
        if (s == State::AuthFailed) {
            std::lock_guard<std::mutex> lk(g_app.mu);
            std::string msg = "[-] " + g_app.errorMsg;
            DrawTextA(dc, msg.c_str(), x, y + 96 + 2 * (kInputH + 22) + kButtonH + 8,
                       g_fontBody, Theme::danger);
        }
    }
    else if (s == State::Authed) {
        std::lock_guard<std::mutex> lk(g_app.mu);

        // "authenticated" pill
        FillRect(dc, x, y, 12, 12, Theme::good);
        DrawTextA(dc, "authenticated", x + 22, y - 1, g_fontBody, Theme::good);

        // username
        char line[256];
        sprintf(line, "welcome, %s", g_app.username.c_str());
        DrawTextA(dc, line, x, y + 28, g_fontTitle, Theme::text);

        // license block
        int ly = y + 70;
        DrawTextA(dc, "licence", x, ly, g_fontLabel, Theme::textMuted);
        ly += 20;
        FillRect(dc, x, ly, kWinW - 2 * kPad, 90, Theme::surface);
        StrokeRect(dc, x, ly, kWinW - 2 * kPad, 90, Theme::border);

        // two columns inside the card
        int col1 = x + 14, col2 = x + 150;

        DrawTextA(dc, "plan",    col1, ly + 10, g_fontLabel, Theme::textMuted);
        DrawTextA(dc, g_app.licensePlan.empty() ? "-" : g_app.licensePlan.c_str(),
                              col2, ly + 10, g_fontBody, Theme::text);

        DrawTextA(dc, "expires", col1, ly + 32, g_fontLabel, Theme::textMuted);
        if (g_app.licenseLifetime)
            DrawTextA(dc, "lifetime", col2, ly + 32, g_fontBody, Theme::accent);
        else
            DrawTextA(dc, g_app.licenseExpires.empty() ? "-" : g_app.licenseExpires.c_str(),
                                  col2, ly + 32, g_fontBody, Theme::text);

        DrawTextA(dc, "key",     col1, ly + 54, g_fontLabel, Theme::textMuted);
        DrawTextA(dc, g_app.licenseCode.empty() ? "-" : g_app.licenseCode.c_str(),
                              col2, ly + 54, g_fontMono, Theme::text);

        // launch status / error toast under the card
        int ty = ly + 90 + 10;
        if (!g_app.launchStatus.empty()) {
            std::string msg = "[+] " + g_app.launchStatus;
            DrawTextA(dc, msg.c_str(), x, ty, g_fontBody, Theme::good);
        } else if (!g_app.errorMsg.empty()) {
            std::string msg = "[-] " + g_app.errorMsg;
            DrawTextA(dc, msg.c_str(), x, ty, g_fontBody, Theme::danger);
        }
    }

    // ── footer ──
    int fy = rc.bottom - kFooterH;
    FillRect(dc, 0, fy, rc.right, 1, Theme::border);
    FillRect(dc, 0, fy + 1, rc.right, kFooterH - 1, Theme::bgAlt);

    {
        // short hwid on the left
        char hbuf[80];
        if (!g_app.hwid.empty()) {
            sprintf(hbuf, "hwid  %.12s...", g_app.hwid.c_str());
            DrawTextA(dc, hbuf, 10, fy + 7, g_fontLabel, Theme::textMuted);
        }

        // status on the right
        const char* st = "";
        COLORREF    sc = Theme::textMuted;
        switch (s) {
            case State::Booting:    st = "restoring";   sc = Theme::textMuted; break;
            case State::NeedLogin:  st = "offline";     sc = Theme::textMuted; break;
            case State::Authing:    st = "connecting";  sc = Theme::accent;    break;
            case State::AuthFailed: st = "error";       sc = Theme::danger;    break;
            case State::Authed:     st = "online";      sc = Theme::good;      break;
        }
        SIZE ts = MeasureA(dc, st, g_fontLabel);
        DrawTextA(dc, st, rc.right - ts.cx - 10, fy + 7, g_fontLabel, sc);
    }

    // blit
    BitBlt(real, 0, 0, rc.right, rc.bottom, dc, 0, 0, SRCCOPY);
    SelectObject(dc, oldBmp);
    DeleteObject(bmp);
    DeleteDC(dc);
    EndPaint(hwnd, &ps);
}

// =====================================================================
//  message handling
// =====================================================================
static void OnStateChanged(State newState)
{
    g_app.state = newState;
    RepositionControls();
    UpdateButtonLabel();
    InvalidateRect(g_hWnd, nullptr, FALSE);

    if (newState == State::Authed) {
        SetFocus(g_hBtnAct);
    } else if (newState == State::NeedLogin || newState == State::AuthFailed) {
        SetFocus(g_hEditUser);
    }
}

static void OnActionClicked()
{
    State s = g_app.state.load();

    if (s == State::Authed) {
        std::string err;
        bool ok = LaunchCheat(err);
        {
            std::lock_guard<std::mutex> lk(g_app.mu);
            if (ok) {
                g_app.errorMsg.clear();
                g_app.launchStatus = "cheat launched successfully";
            } else {
                g_app.errorMsg = err;
                g_app.launchStatus.clear();
            }
        }
        InvalidateRect(g_hWnd, nullptr, FALSE);
        return;
    }

    if (s == State::NeedLogin || s == State::AuthFailed)
    {
        char user[128] = {0}, pass[128] = {0};
        GetWindowTextA(g_hEditUser, user, sizeof(user));
        GetWindowTextA(g_hEditPass, pass, sizeof(pass));
        if (user[0] == '\0' || pass[0] == '\0') {
            std::lock_guard<std::mutex> lk(g_app.mu);
            g_app.errorMsg = "enter username and password";
            g_app.state = State::AuthFailed;
            OnStateChanged(State::AuthFailed);
            return;
        }

        OnStateChanged(State::Authing);
        std::thread(WorkerLogin, std::string(user), std::string(pass)).detach();
    }
}

static void OnLogoutClicked()
{
    WipeSessionToken();
    std::lock_guard<std::mutex> lk(g_app.mu);
    g_app.token.clear();
    g_app.username.clear();
    g_app.licensePlan.clear();
    g_app.licenseExpires.clear();
    g_app.licenseCode.clear();
    SetWindowTextA(g_hEditUser, "");
    SetWindowTextA(g_hEditPass, "");
    OnStateChanged(State::NeedLogin);
}

// ---- window proc --------------------------------------------------
static LRESULT CALLBACK WndProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp)
{
    switch (msg)
    {
    case WM_NCHITTEST:
    {
        POINT pt{ GET_X_LPARAM(lp), GET_Y_LPARAM(lp) };
        ScreenToClient(hwnd, &pt);
        RECT rc; GetClientRect(hwnd, &rc);
        if (pt.y < kTitleH && pt.x < rc.right - kTitleH) return HTCAPTION;
        return HTCLIENT;
    }

    case WM_MOUSEMOVE:
    {
        int mx = GET_X_LPARAM(lp), my = GET_Y_LPARAM(lp);
        RECT rc; GetClientRect(hwnd, &rc);
        bool hov = (mx >= rc.right - kTitleH && mx < rc.right &&
                    my >= 0                 && my < kTitleH);
        if (hov != g_closeHover) {
            g_closeHover = hov;
            InvalidateRect(hwnd, nullptr, FALSE);
        }
        // ask for WM_MOUSELEAVE
        TRACKMOUSEEVENT tme{ sizeof(tme), TME_LEAVE, hwnd, 0 };
        TrackMouseEvent(&tme);
        return 0;
    }
    case WM_MOUSELEAVE:
        if (g_closeHover) { g_closeHover = false; InvalidateRect(hwnd, nullptr, FALSE); }
        return 0;

    case WM_LBUTTONDOWN:
    {
        int mx = GET_X_LPARAM(lp), my = GET_Y_LPARAM(lp);
        RECT rc; GetClientRect(hwnd, &rc);
        if (mx >= rc.right - kTitleH && my < kTitleH) {
            PostMessage(hwnd, WM_CLOSE, 0, 0);
            return 0;
        }
        break;
    }

    case WM_CTLCOLOREDIT:
    case WM_CTLCOLORSTATIC:
    {
        HDC dc = (HDC)wp;
        SetBkColor(dc, Theme::bgAlt);
        SetTextColor(dc, Theme::text);
        return (LRESULT)g_brBgAlt;
    }
    case WM_CTLCOLORBTN:
    {
        HDC dc = (HDC)wp;
        SetBkColor(dc, Theme::bg);
        return (LRESULT)g_brBg;
    }

    case WM_DRAWITEM:
    {
        LPDRAWITEMSTRUCT di = (LPDRAWITEMSTRUCT)lp;
        if (di->CtlID == IDC_BTN_ACTION)      DrawPrimaryButton(di);
        else if (di->CtlID == IDC_BTN_LOGOUT) DrawSecondaryButton(di);
        return TRUE;
    }

    case WM_COMMAND:
        if (HIWORD(wp) == BN_CLICKED) {
            if (LOWORD(wp) == IDC_BTN_ACTION) OnActionClicked();
            if (LOWORD(wp) == IDC_BTN_LOGOUT) OnLogoutClicked();
        }
        return 0;

    case WM_APP_STATE:
        OnStateChanged((State)wp);
        return 0;

    case WM_PAINT:
        PaintWindow(hwnd);
        return 0;

    case WM_ERASEBKGND:
        return 1;

    case WM_DESTROY:
        PostQuitMessage(0);
        return 0;
    }
    return DefWindowProc(hwnd, msg, wp, lp);
}

// =====================================================================
//  setup
// =====================================================================
static void CreateControls(HWND hwnd)
{
    DWORD edit_style = WS_CHILD | ES_AUTOHSCROLL;
    g_hEditUser = CreateWindowExW(0, L"EDIT", L"",
        edit_style, 0, 0, 10, 10, hwnd, (HMENU)IDC_EDIT_USER, nullptr, nullptr);
    g_hEditPass = CreateWindowExW(0, L"EDIT", L"",
        edit_style | ES_PASSWORD, 0, 0, 10, 10, hwnd,
        (HMENU)IDC_EDIT_PASS, nullptr, nullptr);

    // subclass edits for enter/tab handling + repaint on focus
    g_oldEditProc = (WNDPROC)SetWindowLongPtr(g_hEditUser, GWLP_WNDPROC,
                                              (LONG_PTR)EditSubclass);
    SetWindowLongPtr(g_hEditPass, GWLP_WNDPROC, (LONG_PTR)EditSubclass);

    SendMessage(g_hEditUser, WM_SETFONT, (WPARAM)g_fontBody, TRUE);
    SendMessage(g_hEditPass, WM_SETFONT, (WPARAM)g_fontBody, TRUE);

    g_hBtnAct = CreateWindowExW(0, L"BUTTON", L"sign in",
        WS_CHILD | BS_OWNERDRAW | BS_NOTIFY,
        0, 0, 10, 10, hwnd, (HMENU)IDC_BTN_ACTION, nullptr, nullptr);

    g_hBtnLogout = CreateWindowExW(0, L"BUTTON", L"sign out of this machine",
        WS_CHILD | BS_OWNERDRAW | BS_NOTIFY,
        0, 0, 10, 10, hwnd, (HMENU)IDC_BTN_LOGOUT, nullptr, nullptr);
}

static void InitFonts()
{
    g_fontBody  = MakeFont(16, FW_NORMAL, L"Segoe UI");
    g_fontTitle = MakeFont(22, FW_SEMIBOLD, L"Segoe UI");
    g_fontLabel = MakeFont(13, FW_NORMAL, L"Segoe UI");
    g_fontMono  = MakeFont(15, FW_NORMAL, L"Consolas");
}

static void BootAuth()
{
    g_app.hwid = ComputeHwid();
    std::string stored = LoadSessionToken();
    if (stored.empty()) {
        OnStateChanged(State::NeedLogin);
        return;
    }
    {
        std::lock_guard<std::mutex> lk(g_app.mu);
        g_app.token = stored;
    }
    OnStateChanged(State::Booting);
    std::thread(WorkerValidate).detach();
}

// ---- entry point --------------------------------------------------
int WINAPI wWinMain(HINSTANCE hInst, HINSTANCE, LPWSTR cmdLine, int)
{
    // --logout on command line
    if (cmdLine && wcsstr(cmdLine, L"--logout")) {
        WipeSessionToken();
        MessageBoxW(nullptr, L"signed out of this machine.",
                    kAppName, MB_OK | MB_ICONINFORMATION);
        return 0;
    }

    InitCommonControls();

    InitFonts();
    g_brBg      = CreateSolidBrush(Theme::bg);
    g_brBgAlt   = CreateSolidBrush(Theme::bgAlt);
    g_brSurface = CreateSolidBrush(Theme::surface);

    WNDCLASSEXW wc = { sizeof(wc) };
    wc.style         = CS_HREDRAW | CS_VREDRAW;
    wc.lpfnWndProc   = WndProc;
    wc.hInstance     = hInst;
    wc.hCursor       = LoadCursor(nullptr, IDC_ARROW);
    wc.hbrBackground = g_brBg;
    wc.lpszClassName = L"cs2ware_loader_wnd";
    RegisterClassExW(&wc);

    int sw = GetSystemMetrics(SM_CXSCREEN);
    int sh = GetSystemMetrics(SM_CYSCREEN);

    g_hWnd = CreateWindowExW(
        WS_EX_APPWINDOW,
        wc.lpszClassName, kAppName,
        WS_POPUP | WS_VISIBLE,
        (sw - kWinW) / 2, (sh - kWinH) / 2, kWinW, kWinH,
        nullptr, nullptr, hInst, nullptr);

    // soft drop shadow via DWM
    MARGINS m = { 1, 1, 1, 1 };
    DwmExtendFrameIntoClientArea(g_hWnd, &m);

    CreateControls(g_hWnd);
    ShowWindow(g_hWnd, SW_SHOW);
    UpdateWindow(g_hWnd);

    BootAuth();

    MSG msg{};
    while (GetMessage(&msg, nullptr, 0, 0)) {
        if (msg.message == WM_KEYDOWN && msg.wParam == VK_ESCAPE) {
            PostMessage(g_hWnd, WM_CLOSE, 0, 0);
            continue;
        }
        TranslateMessage(&msg);
        DispatchMessage(&msg);
    }

    DeleteObject(g_brBg);
    DeleteObject(g_brBgAlt);
    DeleteObject(g_brSurface);
    DeleteObject(g_fontBody);
    DeleteObject(g_fontTitle);
    DeleteObject(g_fontLabel);
    DeleteObject(g_fontMono);
    return 0;
}
