// =====================================================================
//  cs2ware loader — shared non-UI core
//  HWID fingerprint, DPAPI-encrypted session storage, tiny WinHTTP
//  JSON client, minimal JSON extraction.
// =====================================================================
#pragma once
#define WIN32_LEAN_AND_MEAN
#ifndef _CRT_SECURE_NO_WARNINGS
#define _CRT_SECURE_NO_WARNINGS
#endif
#include <windows.h>
#include <winhttp.h>
#include <shlobj.h>
#include <iphlpapi.h>
#include <wincrypt.h>
#include <intrin.h>

#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

// ── build-time config ────────────────────────────────────────────────
#ifndef CS2W_API_HOST
#define CS2W_API_HOST L"localhost"
#endif
#ifndef CS2W_API_PORT
#define CS2W_API_PORT 4000
#endif
#ifndef CS2W_USE_HTTPS
#define CS2W_USE_HTTPS 0
#endif

namespace Loader
{
    inline const wchar_t* kAppName     = L"cs2ware loader";
    inline const wchar_t* kSessionFile = L"session.bin";
    inline const wchar_t* kCheatExe    = L"cs2ware_external.exe";

    // =================================================================
    //  utility
    // =================================================================
    inline std::wstring WidenUtf8(const std::string& s)
    {
        if (s.empty()) return {};
        int n = MultiByteToWideChar(CP_UTF8, 0, s.c_str(), (int)s.size(), nullptr, 0);
        std::wstring w(n, 0);
        MultiByteToWideChar(CP_UTF8, 0, s.c_str(), (int)s.size(), w.data(), n);
        return w;
    }
    inline std::string NarrowUtf8(const std::wstring& w)
    {
        if (w.empty()) return {};
        int n = WideCharToMultiByte(CP_UTF8, 0, w.c_str(), (int)w.size(),
                                    nullptr, 0, nullptr, nullptr);
        std::string s(n, 0);
        WideCharToMultiByte(CP_UTF8, 0, w.c_str(), (int)w.size(),
                            s.data(), n, nullptr, nullptr);
        return s;
    }

    inline std::wstring AppDataPath()
    {
        wchar_t path[MAX_PATH] = {0};
        SHGetFolderPathW(nullptr, CSIDL_APPDATA, nullptr, 0, path);
        std::wstring dir = std::wstring(path) + L"\\cs2ware";
        CreateDirectoryW(dir.c_str(), nullptr);
        return dir;
    }

    inline std::wstring ExeDir()
    {
        wchar_t buf[MAX_PATH]; GetModuleFileNameW(nullptr, buf, MAX_PATH);
        std::wstring p = buf;
        size_t slash = p.find_last_of(L"\\/");
        return (slash == std::wstring::npos) ? p : p.substr(0, slash);
    }

    // =================================================================
    //  HWID  (SHA-256 of vol-serial + MAC + CPU id + pc name)
    // =================================================================
    inline std::string BytesToHex(const uint8_t* data, size_t n)
    {
        static const char HEX[] = "0123456789abcdef";
        std::string s(n * 2, 0);
        for (size_t i = 0; i < n; i++) {
            s[2*i]     = HEX[(data[i] >> 4) & 0xF];
            s[2*i + 1] = HEX[ data[i]       & 0xF];
        }
        return s;
    }

    inline std::string Sha256Hex(const std::string& in)
    {
        HCRYPTPROV hProv = 0; HCRYPTHASH hHash = 0;
        if (!CryptAcquireContextW(&hProv, nullptr, nullptr, PROV_RSA_AES,
                                  CRYPT_VERIFYCONTEXT)) return {};
        if (!CryptCreateHash(hProv, CALG_SHA_256, 0, 0, &hHash)) {
            CryptReleaseContext(hProv, 0); return {};
        }
        CryptHashData(hHash, (const BYTE*)in.data(), (DWORD)in.size(), 0);
        BYTE out[32]; DWORD n = 32;
        CryptGetHashParam(hHash, HP_HASHVAL, out, &n, 0);
        CryptDestroyHash  (hHash);
        CryptReleaseContext(hProv, 0);
        return BytesToHex(out, n);
    }

    inline std::string ComputeHwid()
    {
        std::string fp;

        DWORD serial = 0, maxComp = 0, flags = 0;
        wchar_t fsName[64] = {0}, volName[64] = {0};
        if (GetVolumeInformationW(L"C:\\", volName, 64, &serial, &maxComp,
                                  &flags, fsName, 64))
        {
            char buf[32]; sprintf(buf, "vol:%08lx", serial);
            fp += buf;
        }

        ULONG size = 0; GetAdaptersInfo(nullptr, &size);
        if (size > 0) {
            std::vector<uint8_t> mem(size);
            auto ai = reinterpret_cast<IP_ADAPTER_INFO*>(mem.data());
            if (GetAdaptersInfo(ai, &size) == NO_ERROR) {
                for (auto* p = ai; p; p = p->Next) {
                    if (p->AddressLength == 6 &&
                        !(p->Address[0] == 0 && p->Address[1] == 0 && p->Address[2] == 0))
                    {
                        char mac[32];
                        sprintf(mac, "|mac:%02x%02x%02x%02x%02x%02x",
                                p->Address[0], p->Address[1], p->Address[2],
                                p->Address[3], p->Address[4], p->Address[5]);
                        fp += mac;
                        break;
                    }
                }
            }
        }

        int regs[4] = {0};
        __cpuid(regs, 0);
        char vendor[13] = {0};
        memcpy(vendor + 0, &regs[1], 4);
        memcpy(vendor + 4, &regs[3], 4);
        memcpy(vendor + 8, &regs[2], 4);
        fp += "|cpu:"; fp += vendor;
        __cpuid(regs, 1);
        char cpub[32]; sprintf(cpub, ":%08x:%08x", regs[0], regs[2]);
        fp += cpub;

        wchar_t name[256]; DWORD nlen = 256;
        if (GetComputerNameW(name, &nlen))
            fp += "|pc:" + NarrowUtf8(name);

        return Sha256Hex(fp);
    }

    // =================================================================
    //  DPAPI session storage
    // =================================================================
    inline bool DpapiProtect(const std::string& plain, std::vector<uint8_t>& out)
    {
        DATA_BLOB in{ (DWORD)plain.size(), (BYTE*)plain.data() };
        DATA_BLOB enc{};
        if (!CryptProtectData(&in, L"cs2ware", nullptr, nullptr, nullptr, 0, &enc))
            return false;
        out.assign(enc.pbData, enc.pbData + enc.cbData);
        LocalFree(enc.pbData);
        return true;
    }
    inline bool DpapiUnprotect(const std::vector<uint8_t>& cipher, std::string& out)
    {
        if (cipher.empty()) return false;
        DATA_BLOB in{ (DWORD)cipher.size(), (BYTE*)cipher.data() };
        DATA_BLOB dec{};
        if (!CryptUnprotectData(&in, nullptr, nullptr, nullptr, nullptr, 0, &dec))
            return false;
        out.assign((char*)dec.pbData, (char*)dec.pbData + dec.cbData);
        LocalFree(dec.pbData);
        return true;
    }
    inline std::wstring SessionPath() { return AppDataPath() + L"\\" + kSessionFile; }

    inline void SaveSessionToken(const std::string& token)
    {
        std::vector<uint8_t> enc;
        if (!DpapiProtect(token, enc)) return;
        HANDLE h = CreateFileW(SessionPath().c_str(), GENERIC_WRITE, 0, nullptr,
                               CREATE_ALWAYS, FILE_ATTRIBUTE_HIDDEN, nullptr);
        if (h == INVALID_HANDLE_VALUE) return;
        DWORD wr = 0; WriteFile(h, enc.data(), (DWORD)enc.size(), &wr, nullptr);
        CloseHandle(h);
    }
    inline std::string LoadSessionToken()
    {
        HANDLE h = CreateFileW(SessionPath().c_str(), GENERIC_READ, 0, nullptr,
                               OPEN_EXISTING, FILE_ATTRIBUTE_HIDDEN, nullptr);
        if (h == INVALID_HANDLE_VALUE) return {};
        LARGE_INTEGER sz; GetFileSizeEx(h, &sz);
        std::vector<uint8_t> buf((size_t)sz.QuadPart);
        DWORD rd = 0; ReadFile(h, buf.data(), (DWORD)buf.size(), &rd, nullptr);
        CloseHandle(h);
        std::string out;
        if (!DpapiUnprotect(buf, out)) return {};
        return out;
    }
    inline void WipeSessionToken() { DeleteFileW(SessionPath().c_str()); }

    // =================================================================
    //  WinHTTP JSON POST
    // =================================================================
    struct HttpResponse { int status = 0; std::string body; };

    inline HttpResponse HttpPostJson(const wchar_t* path,
                                     const std::string& body,
                                     const std::string& bearer = {})
    {
        HttpResponse out;
        HINTERNET hSes = WinHttpOpen(kAppName, WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
                                     WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
        if (!hSes) return out;

        HINTERNET hCon = WinHttpConnect(hSes, CS2W_API_HOST,
                                        (INTERNET_PORT)CS2W_API_PORT, 0);
        if (!hCon) { WinHttpCloseHandle(hSes); return out; }

        DWORD flags = CS2W_USE_HTTPS ? WINHTTP_FLAG_SECURE : 0;
        HINTERNET hReq = WinHttpOpenRequest(hCon, L"POST", path, nullptr,
                                            WINHTTP_NO_REFERER,
                                            WINHTTP_DEFAULT_ACCEPT_TYPES, flags);
        if (!hReq) { WinHttpCloseHandle(hCon); WinHttpCloseHandle(hSes); return out; }

        std::wstring hdrs = L"Content-Type: application/json\r\n";
        if (!bearer.empty())
            hdrs += L"Authorization: Bearer " + WidenUtf8(bearer) + L"\r\n";

        BOOL ok = WinHttpSendRequest(hReq, hdrs.c_str(), (DWORD)-1,
                                     (LPVOID)body.data(), (DWORD)body.size(),
                                     (DWORD)body.size(), 0);
        if (ok) ok = WinHttpReceiveResponse(hReq, nullptr);
        if (ok) {
            DWORD code = 0, sz = sizeof(code);
            WinHttpQueryHeaders(hReq,
                WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                WINHTTP_HEADER_NAME_BY_INDEX, &code, &sz, WINHTTP_NO_HEADER_INDEX);
            out.status = (int)code;

            for (;;) {
                DWORD avail = 0;
                if (!WinHttpQueryDataAvailable(hReq, &avail) || avail == 0) break;
                std::string chunk(avail, 0);
                DWORD read = 0;
                if (!WinHttpReadData(hReq, chunk.data(), avail, &read)) break;
                chunk.resize(read);
                out.body += chunk;
            }
        }

        WinHttpCloseHandle(hReq);
        WinHttpCloseHandle(hCon);
        WinHttpCloseHandle(hSes);
        return out;
    }

    // =================================================================
    //  Tiny JSON helpers (string + escape)
    // =================================================================
    inline std::string JsonEscape(const std::string& s)
    {
        std::string o; o.reserve(s.size() + 4);
        for (char c : s) {
            switch (c) {
            case '"':  o += "\\\""; break;
            case '\\': o += "\\\\"; break;
            case '\b': o += "\\b";  break;
            case '\f': o += "\\f";  break;
            case '\n': o += "\\n";  break;
            case '\r': o += "\\r";  break;
            case '\t': o += "\\t";  break;
            default:
                if ((unsigned char)c < 0x20) { char b[8]; sprintf(b, "\\u%04x", c); o += b; }
                else                          o += c;
            }
        }
        return o;
    }

    inline std::string JsonFindString(const std::string& j, const std::string& key)
    {
        std::string needle = "\"" + key + "\"";
        size_t p = j.find(needle);
        if (p == std::string::npos) return {};
        p = j.find(':', p);
        if (p == std::string::npos) return {};
        p = j.find('"', p);
        if (p == std::string::npos) return {};
        size_t q = p + 1;
        std::string out;
        while (q < j.size() && j[q] != '"') {
            if (j[q] == '\\' && q + 1 < j.size()) { out += j[q+1]; q += 2; continue; }
            out += j[q++];
        }
        return out;
    }
} // namespace Loader
