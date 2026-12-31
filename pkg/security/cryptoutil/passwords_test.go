package cryptoutil

import "testing"

func TestPasswordHashAndOutboxEncryption(t *testing.T) {
	password := "correct horse battery staple"
	encoded, err := HashPassword(password)
	if err != nil {
		t.Fatal(err)
	}
	ok, err := VerifyPassword(encoded, password)
	if err != nil || !ok {
		t.Fatalf("valid password verification = %v, %v", ok, err)
	}
	ok, err = VerifyPassword(encoded, "incorrect horse battery staple")
	if err != nil || ok {
		t.Fatalf("incorrect password verification = %v, %v", ok, err)
	}
}

func TestDummyPasswordHashUsesCurrentVerifier(t *testing.T) {
	for _, password := range []string{"dummy-password-for-timing-equalization", "other"} {
		ok, err := VerifyPassword(DummyPasswordHash(), password)
		if err != nil || ok != (password == "dummy-password-for-timing-equalization") {
			t.Fatalf("dummy verification = %v, %v", ok, err)
		}
	}
}
